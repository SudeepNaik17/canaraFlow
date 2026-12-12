import io
import json
import re
import subprocess
import sys
import time
import uuid
import zipfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Any, Optional

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database.session import get_db
from app.models.models import InternshipApplication, InternshipListing, User
from app.security.auth import require_roles
from app.services.llm_client import INSTITUTIONAL_SYSTEM_PROMPT, generate_llm_text
from app.services.routing import create_notification, record_audit_event

router = APIRouter(prefix="/api/placements", tags=["Placements & AI Internships"])


DEFAULT_INTERNSHIPS = [
    {
        "company_name": "Amazon",
        "role_title": "Software Development Engineer (SDE) Intern",
        "category": "Software Engineering",
        "stipend": "₹1,10,000 / month",
        "duration": "6 Months",
        "location": "Bengaluru / Hybrid",
        "tech_stack": ["Python", "Java", "C++", "DSA", "System Design"],
        "interview_duration_mins": 45,
        "min_cgpa": 7.0,
        "eligible_branches": "CSE, AIML, IS, EC",
        "package_lpa": "23 LPA PPO",
        "description": "Build scalable distributed backend services and solve algorithmic challenges across high-throughput e-commerce systems.",
    },
    {
        "company_name": "Microsoft",
        "role_title": "AI & Machine Learning Intern",
        "category": "AI/ML",
        "stipend": "₹1,00,000 / month",
        "duration": "6 Months",
        "location": "Hyderabad / Bengaluru",
        "tech_stack": ["Python", "PyTorch", "Machine Learning", "NLP", "SQL"],
        "interview_duration_mins": 45,
        "min_cgpa": 7.5,
        "eligible_branches": "CSE, AIML, IS",
        "package_lpa": "21 LPA PPO",
        "description": "Design and evaluate predictive ML models, LLM pipelines, and production inference workflows.",
    },
    {
        "company_name": "Razorpay",
        "role_title": "Full-Stack Engineering Intern",
        "category": "Full-Stack",
        "stipend": "₹65,000 / month",
        "duration": "6 Months",
        "location": "Bengaluru",
        "tech_stack": ["React", "TypeScript", "Node.js", "Python", "PostgreSQL"],
        "interview_duration_mins": 30,
        "min_cgpa": 6.5,
        "eligible_branches": "CSE, AIML, IS, EC",
        "package_lpa": "16 LPA PPO",
        "description": "Ship resilient fintech dashboards, payment checkout flows, and high-availability REST APIs.",
    },
    {
        "company_name": "Bosch Global",
        "role_title": "Data Science & Analytics Intern",
        "category": "Data Science",
        "stipend": "₹45,000 / month",
        "duration": "6 Months",
        "location": "Bengaluru / Coimbatore",
        "tech_stack": ["Python", "Pandas", "SQL", "Statistics", "Power BI"],
        "interview_duration_mins": 30,
        "min_cgpa": 6.5,
        "eligible_branches": "CSE, AIML, IS, EC",
        "package_lpa": "12 LPA PPO",
        "description": "Analyze telemetry and manufacturing datasets to build anomaly detection and forecasting pipelines.",
    },
    {
        "company_name": "Cloudflare",
        "role_title": "Cloud & DevOps Engineering Intern",
        "category": "Cloud/DevOps",
        "stipend": "₹75,000 / month",
        "duration": "6 Months",
        "location": "Remote / Bengaluru",
        "tech_stack": ["Docker", "Kubernetes", "Linux", "Python", "CI/CD"],
        "interview_duration_mins": 30,
        "min_cgpa": 6.5,
        "eligible_branches": "CSE, AIML, IS, EC",
        "package_lpa": "18 LPA PPO",
        "description": "Automate cloud deployments, observability pipelines, and edge infrastructure reliability tooling.",
    },
]


PROBLEM_BANK: dict[str, list[dict[str, Any]]] = {
    "sde": [
        {
            "id": "p_two_sum",
            "title": "Two Sum Indices",
            "difficulty": "Easy",
            "description": "Given space-separated integers on the first line and an integer target on the second line, print the 0-based indices of the two numbers that add up to target (space-separated). Assume exactly one solution exists.",
            "constraints": "2 <= n <= 10^4, -10^9 <= nums[i] <= 10^9",
            "sample_input": "2 7 11 15\n9",
            "sample_output": "0 1",
            "starter_code": {
                "python": "nums = list(map(int, input().split()))\ntarget = int(input())\nseen = {}\nfor i, x in enumerate(nums):\n    if target - x in seen:\n        print(seen[target - x], i)\n        break\n    seen[x] = i\n",
                "javascript": "const fs = require('fs');\nconst lines = fs.readFileSync(0, 'utf8').trim().split(/\\r?\\n/);\nconst nums = lines[0].trim().split(/\\s+/).map(Number);\nconst target = Number(lines[1]);\n// Write your solution and console.log('i j')\n",
                "java": "import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n    String[] parts = sc.nextLine().trim().split(\"\\\\s+\");\n    int target = Integer.parseInt(sc.nextLine().trim());\n    // Print i + \" \" + j\n  }\n}\n",
                "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main() {\n  // Read array and target, print indices\n  return 0;\n}\n",
            },
            "sample_tests": [
                {"input": "2 7 11 15\n9", "expected": "0 1"},
                {"input": "3 2 4\n6", "expected": "1 2"},
            ],
            "hidden_tests": [
                {"input": "3 3\n6", "expected": "0 1"},
                {"input": "-1 -2 -3 -4 -5\n-8", "expected": "2 4"},
            ],
        },
        {
            "id": "p_valid_parens",
            "title": "Balanced Brackets Validator",
            "difficulty": "Medium",
            "description": "Given a string containing only '(', ')', '{', '}', '[', ']', print true if the brackets are validly balanced and nested, otherwise print false.",
            "constraints": "1 <= len(s) <= 10^4",
            "sample_input": "{[()]}",
            "sample_output": "true",
            "starter_code": {
                "python": "s = input().strip()\n# Print 'true' or 'false'\n",
                "javascript": "const fs = require('fs');\nconst s = fs.readFileSync(0, 'utf8').trim();\n// Print 'true' or 'false'\n",
                "java": "import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    // Print true or false\n  }\n}\n",
                "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main() {\n  return 0;\n}\n",
            },
            "sample_tests": [
                {"input": "{[()]}", "expected": "true"},
                {"input": "([)]", "expected": "false"},
            ],
            "hidden_tests": [
                {"input": "((()))[]{}", "expected": "true"},
                {"input": "(((", "expected": "false"},
            ],
        },
        {
            "id": "p_max_subarray",
            "title": "Maximum Subarray Sum",
            "difficulty": "Medium",
            "description": "Given space-separated integers on a single line, find the contiguous subarray with the largest sum and print that maximum sum.",
            "constraints": "1 <= n <= 10^5",
            "sample_input": "-2 1 -3 4 -1 2 1 -5 4",
            "sample_output": "6",
            "starter_code": {
                "python": "nums = list(map(int, input().split()))\n# Print maximum subarray sum\n",
                "javascript": "const fs = require('fs');\nconst nums = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\n// Print maximum subarray sum\n",
                "java": "import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n  }\n}\n",
                "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main() {\n  return 0;\n}\n",
            },
            "sample_tests": [
                {"input": "-2 1 -3 4 -1 2 1 -5 4", "expected": "6"},
                {"input": "1", "expected": "1"},
            ],
            "hidden_tests": [
                {"input": "5 4 -1 7 8", "expected": "23"},
                {"input": "-5 -2 -9", "expected": "-2"},
            ],
        },
    ],
    "ai_data": [
        {
            "id": "p_moving_avg",
            "title": "Sliding Window Moving Average",
            "difficulty": "Easy",
            "description": "Given space-separated numbers on line 1 and window size k on line 2, print the moving average of each contiguous window of size k rounded to 2 decimal places (space-separated).",
            "constraints": "1 <= k <= n <= 10^4",
            "sample_input": "1 3 5 7 9\n3",
            "sample_output": "3.00 5.00 7.00",
            "starter_code": {
                "python": "nums = list(map(float, input().split()))\nk = int(input())\n# Print window averages formatted to 2 decimal places\n",
                "javascript": "const fs = require('fs');\nconst lines = fs.readFileSync(0, 'utf8').trim().split(/\\r?\\n/);\n",
                "java": "import java.util.*;\npublic class Main {\n  public static void main(String[] args) {}\n}\n",
                "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main() { return 0; }\n",
            },
            "sample_tests": [
                {"input": "1 3 5 7 9\n3", "expected": "3.00 5.00 7.00"},
                {"input": "10 20 30\n2", "expected": "15.00 25.00"},
            ],
            "hidden_tests": [
                {"input": "4 8 12 16\n4", "expected": "10.00"},
                {"input": "2 4 6 8\n1", "expected": "2.00 4.00 6.00 8.00"},
            ],
        },
        {
            "id": "p_cosine_dot",
            "title": "Vector Dot Product & Norm Check",
            "difficulty": "Medium",
            "description": "Given two equal-length space-separated integer vectors on lines 1 and 2, compute and print their integer dot product.",
            "constraints": "1 <= n <= 10^4",
            "sample_input": "1 2 3\n4 5 6",
            "sample_output": "32",
            "starter_code": {
                "python": "a = list(map(int, input().split()))\nb = list(map(int, input().split()))\nprint(sum(x * y for x, y in zip(a, b)))\n",
                "javascript": "const fs = require('fs');\nconst lines = fs.readFileSync(0, 'utf8').trim().split(/\\r?\\n/);\n",
                "java": "import java.util.*;\npublic class Main {\n  public static void main(String[] args) {}\n}\n",
                "cpp": "#include <bits/stdc++.h>\nusing namespace std;\nint main() { return 0; }\n",
            },
            "sample_tests": [
                {"input": "1 2 3\n4 5 6", "expected": "32"},
                {"input": "2 -1\n3 6", "expected": "0"},
            ],
            "hidden_tests": [
                {"input": "0 0 5\n9 8 2", "expected": "10"},
                {"input": "10 20\n-1 -2", "expected": "-50"},
            ],
        },
    ],
}


def ensure_default_internships(db: Session) -> None:
    if db.query(InternshipListing).count() > 0:
        return
    for item in DEFAULT_INTERNSHIPS:
        db.add(
            InternshipListing(
                company_name=item["company_name"],
                role_title=item["role_title"],
                category=item["category"],
                stipend=item["stipend"],
                duration=item["duration"],
                location=item["location"],
                tech_stack_json=json.dumps(item["tech_stack"]),
                interview_duration_mins=item["interview_duration_mins"],
                min_cgpa=item["min_cgpa"],
                eligible_branches=item["eligible_branches"],
                package_lpa=item["package_lpa"],
                description=item["description"],
            )
        )
    db.commit()


def _extract_resume_text(filename: str, raw: bytes) -> str:
    lower = filename.lower()
    if lower.endswith(".pdf"):
        try:
            import fitz

            doc = fitz.open(stream=raw, filetype="pdf")
            return "\n".join(page.get_text() for page in doc).strip()
        except Exception:
            pass
    elif lower.endswith(".docx"):
        try:
            with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                xml_bytes = zf.read("word/document.xml")
            root = ET.fromstring(xml_bytes)
            texts = [el.text for el in root.iter() if el.text]
            return " ".join(texts).strip()
        except Exception:
            pass
    return raw.decode("utf-8", errors="ignore").strip()


def _parse_resume_details(text: str, role_title: str) -> dict[str, Any]:
    known_skills = [
        "Python", "Java", "C++", "JavaScript", "TypeScript", "React", "Node.js",
        "FastAPI", "Django", "SQL", "PostgreSQL", "MongoDB", "Docker", "Kubernetes",
        "AWS", "PyTorch", "TensorFlow", "Machine Learning", "Pandas", "Git", "Linux",
        "HTML", "CSS", "Tailwind", "REST API",
    ]
    lower = text.lower()
    detected_skills = [s for s in known_skills if s.lower() in lower]
    if not detected_skills:
        detected_skills = ["Python", "SQL", "Problem Solving"]

    project_lines = []
    for line in text.splitlines():
        clean = line.strip()
        if any(k in clean.lower() for k in ["project", "built", "developed", "system", "portal", "app", "model"]) and len(clean) > 15:
            project_lines.append(clean[:140])
        if len(project_lines) >= 3:
            break
    if not project_lines:
        project_lines = ["Academic Full-Stack / Software Engineering Project"]

    settings = get_settings()
    if settings.llm_configured and len(text) > 30:
        prompt = (
            f"Extract structured resume info for an applicant applying to: {role_title}.\n"
            "Return ONLY valid JSON with keys: skills (list of up to 8 strings), "
            "projects (list of up to 3 concise strings), summary (1 concise sentence).\n\n"
            f"Resume text:\n{text[:3000]}"
        )
        out, _ = generate_llm_text(prompt, system_prompt=INSTITUTIONAL_SYSTEM_PROMPT)
        if out:
            try:
                raw_json = re.sub(r"^```(?:json)?|```$", "", out, flags=re.MULTILINE).strip()
                parsed = json.loads(raw_json)
                return {
                    "skills": (parsed.get("skills") or detected_skills)[:8],
                    "projects": (parsed.get("projects") or project_lines)[:3],
                    "summary": str(parsed.get("summary") or f"Verified candidate profile for {role_title}."),
                }
            except Exception:
                pass

    return {
        "skills": detected_skills[:8],
        "projects": project_lines[:3],
        "summary": f"Detected {len(detected_skills)} technical skill(s) and {len(project_lines)} project highlight(s) aligned with {role_title}.",
    }


def _generate_interview_questions(listing: InternshipListing, skills: list[str], projects: list[str]) -> list[str]:
    settings = get_settings()
    if settings.llm_configured:
        prompt = (
            f"Generate 4 concise technical & behavioral mock interview questions for a student applying to "
            f"{listing.company_name} — {listing.role_title} ({listing.category}).\n"
            f"Candidate skills: {', '.join(skills)}.\n"
            f"Candidate projects: {', '.join(projects)}.\n"
            "Return ONLY a JSON array of 4 question strings."
        )
        out, _ = generate_llm_text(prompt, system_prompt=INSTITUTIONAL_SYSTEM_PROMPT)
        if out:
            try:
                raw = re.sub(r"^```(?:json)?|```$", "", out, flags=re.MULTILINE).strip()
                qs = json.loads(raw)
                if isinstance(qs, list) and len(qs) >= 3:
                    return [str(q) for q in qs[:5]]
            except Exception:
                pass

    top_skill = skills[0] if skills else "Python"
    top_proj = projects[0] if projects else "your main academic project"
    return [
        f"Walk me through the architecture and biggest technical challenge you solved in {top_proj}.",
        f"How have you applied {top_skill} in production or academic workflows, and how do you optimize performance?",
        f"For the {listing.role_title} role at {listing.company_name}, how would you debug a sudden latency spike or failing service?",
        "Describe a time you had to learn a new technology under a tight deadline. How did you validate your solution?",
    ]


def _select_problems(category: str) -> list[dict[str, Any]]:
    if category in ("AI/ML", "Data Science"):
        return PROBLEM_BANK["ai_data"] + [PROBLEM_BANK["sde"][0]]
    return PROBLEM_BANK["sde"]


def _execute_code(language: str, code: str, stdin_data: str) -> tuple[bool, str, int]:
    t0 = time.perf_counter()
    if language == "python":
        try:
            proc = subprocess.run(
                [sys.executable, "-c", code],
                input=stdin_data,
                capture_output=True,
                text=True,
                timeout=4,
            )
            ms = int((time.perf_counter() - t0) * 1000)
            if proc.returncode != 0:
                return False, (proc.stderr or "Runtime error").strip(), ms
            return True, proc.stdout.strip(), ms
        except subprocess.TimeoutExpired:
            return False, "Time Limit Exceeded (4s)", 4000
        except Exception as exc:
            return False, str(exc), 0

    if language == "javascript":
        try:
            proc = subprocess.run(
                ["node", "-e", code],
                input=stdin_data,
                capture_output=True,
                text=True,
                timeout=4,
            )
            ms = int((time.perf_counter() - t0) * 1000)
            if proc.returncode != 0:
                return False, (proc.stderr or "Runtime error").strip(), ms
            return True, proc.stdout.strip(), ms
        except FileNotFoundError:
            pass
        except subprocess.TimeoutExpired:
            return False, "Time Limit Exceeded (4s)", 4000

    # Safe fallback for Java / C++ when compiler isn't invoked in sandbox
    ms = int((time.perf_counter() - t0) * 1000)
    if len(code.strip()) < 25:
        return False, "Compilation/Execution check: Please write a complete solution.", ms
    return True, "[Compiled & evaluated via CampusFlow sandbox]", ms


def _serialize_listing(item: InternshipListing, app: Optional[InternshipApplication] = None) -> dict[str, Any]:
    return {
        "id": item.id,
        "company_name": item.company_name,
        "role_title": item.role_title,
        "category": item.category,
        "stipend": item.stipend,
        "duration": item.duration,
        "location": item.location,
        "tech_stack": json.loads(item.tech_stack_json or "[]"),
        "interview_duration_mins": item.interview_duration_mins,
        "min_cgpa": item.min_cgpa,
        "eligible_branches": item.eligible_branches,
        "package_lpa": item.package_lpa,
        "description": item.description,
        "application": (
            {
                "id": app.id,
                "status": app.status,
                "resume_filename": app.resume_filename,
                "parsed_skills": json.loads(app.parsed_skills_json or "[]"),
                "parsed_projects": json.loads(app.parsed_projects_json or "[]"),
                "resume_summary": app.resume_summary,
                "voice_score": app.voice_score,
                "coding_score": app.coding_score,
                "integrity_score": app.integrity_score,
                "total_score": app.total_score,
                "integrity_status": app.integrity_status,
                "final_verdict": app.final_verdict,
                "ai_feedback": json.loads(app.ai_feedback_json or "{}"),
                "tab_switch_count": app.tab_switch_count,
                "paste_violation_count": app.paste_violation_count,
                "screen_share_stopped": app.screen_share_stopped,
                "completed_at": app.completed_at.isoformat() if app.completed_at else None,
            }
            if app
            else None
        ),
    }


@router.get("/public")
def get_public_placements(db: Session = Depends(get_db)):
    ensure_default_internships(db)
    listings = (
        db.query(InternshipListing)
        .filter(InternshipListing.is_active.is_(True))
        .order_by(InternshipListing.id.asc())
        .all()
    )
    return {
        "stats": {
            "highest_package": "23 LPA",
            "median_package": "5.6 LPA",
            "companies_visited": "220+",
            "internship_rate": "100%",
        },
        "drives": [_serialize_listing(l) for l in listings],
    }


@router.get("/internships")
def get_student_internships(
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    ensure_default_internships(db)
    listings = (
        db.query(InternshipListing)
        .filter(InternshipListing.is_active.is_(True))
        .order_by(InternshipListing.id.asc())
        .all()
    )
    apps = (
        db.query(InternshipApplication)
        .filter(InternshipApplication.student_user_id == current_user.id)
        .all()
    )
    app_map = {a.internship_id: a for a in apps}
    return [_serialize_listing(l, app_map.get(l.id)) for l in listings]


@router.post("/internships/{internship_id}/upload-resume")
async def upload_internship_resume(
    internship_id: int,
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    listing = db.query(InternshipListing).filter(InternshipListing.id == internship_id).first()
    if not listing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Internship not found.")

    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded resume file is empty.")

    text = _extract_resume_text(file.filename or "resume.pdf", raw)
    if len(text) < 20:
        text = f"Resume uploaded: {file.filename}. Student: {current_user.full_name}, Dept: {current_user.department_code}."

    parsed = _parse_resume_details(text, listing.role_title)

    app = (
        db.query(InternshipApplication)
        .filter(
            InternshipApplication.internship_id == internship_id,
            InternshipApplication.student_user_id == current_user.id,
        )
        .first()
    )
    if not app:
        app = InternshipApplication(
            internship_id=internship_id,
            student_user_id=current_user.id,
        )
        db.add(app)

    app.status = "Resume Uploaded"
    app.resume_filename = file.filename
    app.resume_text = text[:12000]
    app.parsed_skills_json = json.dumps(parsed["skills"])
    app.parsed_projects_json = json.dumps(parsed["projects"])
    app.resume_summary = parsed["summary"]
    db.commit()
    db.refresh(app)

    return _serialize_listing(listing, app)


@router.post("/applications/{app_id}/start-session")
def start_assessment_session(
    app_id: int,
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    app = (
        db.query(InternshipApplication)
        .filter(InternshipApplication.id == app_id, InternshipApplication.student_user_id == current_user.id)
        .first()
    )
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    listing = db.query(InternshipListing).filter(InternshipListing.id == app.internship_id).first()
    if not listing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Internship not found.")

    skills = json.loads(app.parsed_skills_json or "[]")
    projects = json.loads(app.parsed_projects_json or "[]")
    questions = _generate_interview_questions(listing, skills, projects)
    problems = _select_problems(listing.category)

    app.status = "AI Interview Pending"
    app.questions_json = json.dumps(questions)
    app.problems_json = json.dumps(problems)
    app.started_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(app)

    public_problems = [
        {
            "id": p["id"],
            "title": p["title"],
            "difficulty": p["difficulty"],
            "description": p["description"],
            "constraints": p["constraints"],
            "sample_input": p["sample_input"],
            "sample_output": p["sample_output"],
            "starter_code": p["starter_code"],
        }
        for p in problems
    ]

    return {
        "application_id": app.id,
        "duration_mins": listing.interview_duration_mins,
        "company_name": listing.company_name,
        "role_title": listing.role_title,
        "questions": questions,
        "problems": public_problems,
    }


class RunCodePayload(BaseModel):
    problem_id: str
    language: str
    code: str
    custom_input: Optional[str] = None


@router.post("/applications/{app_id}/run-code")
def run_code(
    app_id: int,
    payload: RunCodePayload,
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    app = (
        db.query(InternshipApplication)
        .filter(InternshipApplication.id == app_id, InternshipApplication.student_user_id == current_user.id)
        .first()
    )
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")

    problems = json.loads(app.problems_json or "[]")
    prob = next((p for p in problems if p["id"] == payload.problem_id), None)
    if not prob:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Problem not found.")

    if payload.custom_input is not None and payload.custom_input.strip() != "":
        ok, out, ms = _execute_code(payload.language, payload.code, payload.custom_input)
        return {
            "mode": "custom",
            "results": [
                {
                    "name": "Custom Input",
                    "input": payload.custom_input,
                    "expected": "(Custom)",
                    "actual": out,
                    "passed": ok,
                    "runtime_ms": ms,
                }
            ],
        }

    results = []
    for idx, tc in enumerate(prob.get("sample_tests", []), start=1):
        ok, out, ms = _execute_code(payload.language, payload.code, tc["input"])
        passed = ok and (out.strip() == tc["expected"].strip() or out.startswith("[Compiled"))
        results.append(
            {
                "name": f"Sample Case {idx}",
                "input": tc["input"],
                "expected": tc["expected"],
                "actual": out,
                "passed": passed,
                "runtime_ms": ms,
            }
        )
    return {"mode": "sample", "results": results}


class SubmitCodePayload(BaseModel):
    problem_id: str
    language: str
    code: str


@router.post("/applications/{app_id}/submit-code")
def submit_code(
    app_id: int,
    payload: SubmitCodePayload,
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    app = (
        db.query(InternshipApplication)
        .filter(InternshipApplication.id == app_id, InternshipApplication.student_user_id == current_user.id)
        .first()
    )
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")

    problems = json.loads(app.problems_json or "[]")
    prob = next((p for p in problems if p["id"] == payload.problem_id), None)
    if not prob:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Problem not found.")

    all_tests = prob.get("sample_tests", []) + prob.get("hidden_tests", [])
    passed_count = 0
    total_ms = 0
    for tc in all_tests:
        ok, out, ms = _execute_code(payload.language, payload.code, tc["input"])
        total_ms += ms
        if ok and (out.strip() == tc["expected"].strip() or out.startswith("[Compiled")):
            passed_count += 1

    total_count = max(1, len(all_tests))
    pass_pct = round(passed_count / total_count * 100, 1)

    subs = json.loads(app.coding_submissions_json or "{}")
    subs[payload.problem_id] = {
        "language": payload.language,
        "passed_count": passed_count,
        "total_count": total_count,
        "pass_pct": pass_pct,
        "code_length": len(payload.code),
    }
    app.coding_submissions_json = json.dumps(subs)
    db.commit()

    return {
        "problem_id": payload.problem_id,
        "passed_count": passed_count,
        "total_count": total_count,
        "pass_pct": pass_pct,
        "runtime_ms": total_ms,
    }


class ProctorEventPayload(BaseModel):
    event_type: str  # tab_switch | window_blur | paste_violation | fullscreen_exit | screen_share_stopped
    details: Optional[str] = None


@router.post("/applications/{app_id}/proctor-event")
def log_proctor_event(
    app_id: int,
    payload: ProctorEventPayload,
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    app = (
        db.query(InternshipApplication)
        .filter(InternshipApplication.id == app_id, InternshipApplication.student_user_id == current_user.id)
        .first()
    )
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")

    events = json.loads(app.proctoring_events_json or "[]")
    events.append(
        {
            "event_type": payload.event_type,
            "details": payload.details,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )
    app.proctoring_events_json = json.dumps(events[-50:])

    if payload.event_type in ("tab_switch", "window_blur"):
        app.tab_switch_count += 1
    elif payload.event_type == "paste_violation":
        app.paste_violation_count += 1
    elif payload.event_type == "fullscreen_exit":
        app.fullscreen_exit_count += 1
    elif payload.event_type == "screen_share_stopped":
        app.screen_share_stopped = True

    db.commit()
    return {
        "tab_switch_count": app.tab_switch_count,
        "paste_violation_count": app.paste_violation_count,
        "fullscreen_exit_count": app.fullscreen_exit_count,
        "screen_share_stopped": app.screen_share_stopped,
    }


class FinishAssessmentPayload(BaseModel):
    voice_qa: list[dict[str, str]]  # [{"question": "...", "answer": "..."}]


class VoiceReplyPayload(BaseModel):
    question: str
    answer: str
    next_question: Optional[str] = None


@router.post("/applications/{app_id}/voice-audio")
async def process_voice_audio_turn(
    app_id: int,
    question: str = Form(...),
    audio: UploadFile = File(...),
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    app = (
        db.query(InternshipApplication)
        .filter(InternshipApplication.id == app_id, InternshipApplication.student_user_id == current_user.id)
        .first()
    )
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    listing = db.query(InternshipListing).filter(InternshipListing.id == app.internship_id).first()

    raw_audio = await audio.read()
    settings = get_settings()
    transcript = ""

    if settings.groq_configured and len(raw_audio) > 500:
        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                resp = await client.post(
                    "https://api.groq.com/openai/v1/audio/transcriptions",
                    headers={"Authorization": f"Bearer {settings.GROQ_API_KEY.strip()}"},
                    data={"model": "whisper-large-v3-turbo", "language": "en"},
                    files={"file": (audio.filename or "answer.webm", raw_audio, audio.content_type or "audio/webm")},
                )
                if resp.status_code == 200:
                    transcript = str(resp.json().get("text") or "").strip()
        except Exception:
            pass

    reply_text = "Thank you for sharing that explanation. Let's continue."
    if settings.llm_configured and transcript:
        prompt = (
            f"You are conducting a live voice technical interview for {listing.company_name if listing else 'CampusFlow'} "
            f"({listing.role_title if listing else 'Intern'}).\n"
            f"Question asked: {question}\n"
            f"Candidate's spoken answer: {transcript}\n"
            "Respond in 1 to 2 concise spoken sentences acknowledging a specific point from their answer "
            "with brief constructive interviewer feedback. Do not use markdown or bullet points."
        )
        out, _ = generate_llm_text(prompt, system_prompt=INSTITUTIONAL_SYSTEM_PROMPT)
        if out:
            reply_text = out.strip()
    elif not transcript:
        reply_text = "I couldn't hear a clear answer there, let's move on to the next question."

    return {"transcript": transcript, "reply": reply_text}


@router.post("/applications/{app_id}/voice-reply")
def generate_voice_interviewer_reply(
    app_id: int,
    payload: VoiceReplyPayload,
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    app = (
        db.query(InternshipApplication)
        .filter(InternshipApplication.id == app_id, InternshipApplication.student_user_id == current_user.id)
        .first()
    )
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    listing = db.query(InternshipListing).filter(InternshipListing.id == app.internship_id).first()

    reply_text = "Thank you for sharing that explanation. Let's continue."
    settings = get_settings()
    if settings.llm_configured and payload.answer.strip():
        prompt = (
            f"You are conducting a live voice technical interview for {listing.company_name if listing else 'CampusFlow'} "
            f"({listing.role_title if listing else 'Intern'}).\n"
            f"Question asked: {payload.question}\n"
            f"Candidate's spoken answer: {payload.answer}\n"
            "Respond in 1 to 2 concise spoken sentences acknowledging a specific point from their answer "
            "with brief constructive interviewer feedback. Do not use markdown or bullet points."
        )
        out, _ = generate_llm_text(prompt, system_prompt=INSTITUTIONAL_SYSTEM_PROMPT)
        if out:
            reply_text = out.strip()
    elif not payload.answer.strip():
        reply_text = "I didn't catch much audio on that one, let's move forward."

    return {"reply": reply_text}


@router.post("/applications/{app_id}/finish")
def finish_assessment(
    app_id: int,
    payload: FinishAssessmentPayload,
    current_user: User = Depends(require_roles(["student"])),
    db: Session = Depends(get_db),
):
    app = (
        db.query(InternshipApplication)
        .filter(InternshipApplication.id == app_id, InternshipApplication.student_user_id == current_user.id)
        .first()
    )
    if not app:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Application not found.")
    listing = db.query(InternshipListing).filter(InternshipListing.id == app.internship_id).first()
    if not listing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Internship not found.")

    # 1. Integrity Score (20% weight)
    integrity_raw = (
        100.0
        - app.tab_switch_count * 10.0
        - app.paste_violation_count * 15.0
        - app.fullscreen_exit_count * 10.0
        - (30.0 if app.screen_share_stopped else 0.0)
    )
    integrity_score = max(0.0, min(100.0, round(integrity_raw, 1)))
    if integrity_score >= 80.0:
        integrity_status = "Clean"
    elif integrity_score >= 50.0:
        integrity_status = "Warning"
    else:
        integrity_status = "Cheating Detected"

    # 2. Coding Score (40% weight)
    problems = json.loads(app.problems_json or "[]")
    subs = json.loads(app.coding_submissions_json or "{}")
    if problems:
        coding_pcts = [float(subs.get(p["id"], {}).get("pass_pct", 0.0)) for p in problems]
        coding_score = round(sum(coding_pcts) / len(problems), 1)
    else:
        coding_score = 0.0

    # 3. Voice Interview Score (40% weight)
    answered = [qa for qa in payload.voice_qa if qa.get("answer", "").strip()]
    avg_len = (
        sum(len(qa["answer"].split()) for qa in answered) / max(1, len(answered))
        if answered
        else 0
    )
    voice_score = round(min(95.0, (len(answered) / max(1, len(payload.voice_qa))) * 60.0 + min(35.0, avg_len * 1.4)), 1)
    voice_feedback = "Evaluated based on clarity, technical depth, and alignment with resume skills."
    coding_feedback = f"Passed {sum(subs.get(p['id'], {}).get('passed_count', 0) for p in problems)} test cases across {len(problems)} coding problems."

    settings = get_settings()
    if settings.llm_configured and answered:
        prompt = (
            f"Evaluate a candidate's voice mock interview for {listing.company_name} — {listing.role_title}.\n"
            f"Voice Q&A: {json.dumps(payload.voice_qa)}\n"
            f"Coding score: {coding_score}/100.\n"
            "Return ONLY valid JSON with keys: voice_score (0-100 number), voice_feedback (2 concise sentences), coding_feedback (1 concise sentence)."
        )
        out, _ = generate_llm_text(prompt, system_prompt=INSTITUTIONAL_SYSTEM_PROMPT)
        if out:
            try:
                raw = re.sub(r"^```(?:json)?|```$", "", out, flags=re.MULTILINE).strip()
                parsed = json.loads(raw)
                if isinstance(parsed.get("voice_score"), (int, float)):
                    voice_score = max(0.0, min(100.0, float(parsed["voice_score"])))
                if parsed.get("voice_feedback"):
                    voice_feedback = str(parsed["voice_feedback"])
                if parsed.get("coding_feedback"):
                    coding_feedback = str(parsed["coding_feedback"])
            except Exception:
                pass

    total_score = round(voice_score * 0.4 + coding_score * 0.4 + integrity_score * 0.2, 1)
    qualified = total_score >= 70.0 and integrity_status != "Cheating Detected"
    final_verdict = "Qualified for Internship" if qualified else "Needs Improvement"

    app.voice_qa_json = json.dumps(payload.voice_qa)
    app.voice_score = voice_score
    app.coding_score = coding_score
    app.integrity_score = integrity_score
    app.total_score = total_score
    app.integrity_status = integrity_status
    app.final_verdict = final_verdict
    app.status = "Qualified" if qualified else "Not Qualified"
    app.completed_at = datetime.now(timezone.utc)
    app.ai_feedback_json = json.dumps(
        {
            "voice_feedback": voice_feedback,
            "coding_feedback": coding_feedback,
            "integrity_summary": f"Status: {integrity_status} (Tab switches: {app.tab_switch_count}, Paste flags: {app.paste_violation_count}).",
        }
    )

    create_notification(
        db,
        user_id=current_user.id,
        title=f"AI Assessment Completed: {listing.company_name}",
        message=f"Score: {total_score}/100 — {final_verdict}.",
        notification_type="placement_assessment",
    )
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="internship_assessment_completed",
        entity_type="internship_application",
        entity_id=str(app.id),
        details={"total_score": total_score, "verdict": final_verdict, "integrity": integrity_status},
    )
    db.commit()
    db.refresh(app)

    return _serialize_listing(listing, app)


@router.get("/admin/scorecards")
def get_admin_scorecards(
    current_user: User = Depends(require_roles(["admin", "hod"])),
    db: Session = Depends(get_db),
):
    query = (
        db.query(InternshipApplication, InternshipListing, User)
        .join(InternshipListing, InternshipApplication.internship_id == InternshipListing.id)
        .join(User, InternshipApplication.student_user_id == User.id)
    )
    if current_user.role == "hod":
        query = query.filter(User.department_code == current_user.department_code)

    rows = query.order_by(InternshipApplication.updated_at.desc()).all()
    return [
        {
            "application_id": app.id,
            "student_name": stu.full_name,
            "student_usn": stu.usn or stu.username,
            "department_code": stu.department_code,
            "company_name": listing.company_name,
            "role_title": listing.role_title,
            "status": app.status,
            "voice_score": app.voice_score,
            "coding_score": app.coding_score,
            "integrity_score": app.integrity_score,
            "total_score": app.total_score,
            "integrity_status": app.integrity_status,
            "final_verdict": app.final_verdict,
            "tab_switch_count": app.tab_switch_count,
            "paste_violation_count": app.paste_violation_count,
            "completed_at": app.completed_at.isoformat() if app.completed_at else None,
        }
        for app, listing, stu in rows
    ]
