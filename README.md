# CampusFlow AI

**Multi-Agent AI System for Autonomous Institutional Workflow Management**

CampusFlow AI connects students, faculty, and administrators through a centralized institutional workflow platform coordinated by six specialized AI agents and a LangGraph orchestrator.

---

## Architecture Overview

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Lucide React
- **Backend:** FastAPI, SQLAlchemy ORM, Pydantic v2, PyJWT + bcrypt, SlowAPI, ReportLab (PDF issuance)
- **Database:** SQLite for local development (`campusflow.db`), PostgreSQL / Supabase compatible via `DATABASE_URL`
- **Multi-Agent System (`backend/app/agents/`):**
  1. **Request Understanding Agent (`request_agent.py`)** — Classifies intents (`leave_application`, `complaint_registration`, `certificate_request`, `attendance_inquiry`, `fee_inquiry`, `knowledge_query`), extracts structured JSON, and asks follow-up questions when required fields are missing.
  2. **Verification Agent (`verification_agent.py`)** — Deterministically verifies authenticated student identity, field validity, attendance compliance (`75%` rule), duplicate leave overlaps, and certificate clearance rules.
  3. **Workflow Orchestration Agent (`workflow_agent.py`)** — Routes validated tasks to Faculty Advisors or departmental Administrators, enforces explicit states (`Submitted`, `Under Verification`, `Pending Approval`, `Approved`, `Rejected`, `Completed`), and gates PDF certificate generation behind authorized human approval.
  4. **Knowledge Retrieval Agent (`knowledge_agent.py`)** — Indexes `.pdf` (PyMuPDF), `.md`, and `.txt` policy documents, performs vector similarity retrieval (Gemini embeddings or TF-IDF cosine fallback), and answers strictly from retrieved excerpts with citations.
  5. **Notification Agent (`notification_agent.py`)** — Creates persistent in-app notifications (with optional SMTP email delivery when configured).
  6. **Audit Agent (`audit_agent.py`)** — Records agent execution traces (`agent_logs`) and immutable institutional actions (`audit_logs`).
  7. **Central Orchestrator (`orchestrator.py`)** — LangGraph `StateGraph` coordinating the end-to-end multi-agent pipeline.

---

## Running Locally

### 1. Environment Variables
Copy `.env.example` to `.env` in the repository root and configure as needed.
- `DATABASE_URL` (defaults to SQLite `backend/campusflow.db`; set to PostgreSQL/Supabase URL for production)
- `SECRET_KEY` (set a strong random key in production)
- `GEMINI_API_KEY` (optional; deterministic policy/NLP fallback runs automatically when omitted)

### 2. Backend
```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

### 3. Frontend
```powershell
cd frontend
npm run dev
```
Open `http://localhost:5173`.

### 4. Backend Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v tests\test_campusflow.py
```

---

## Seeded Local Development Accounts

| Role | Email | Password |
| :--- | :--- | :--- |
| Student (CSE, Fee Clear) | `aarav.sharma@campusflow.edu` | `Student@123` |
| Student (ECE, Fee Clear) | `priya.menon@campusflow.edu` | `Student@123` |
| Student (CSE, Fee Pending) | `rohan.verma@campusflow.edu` | `Student@123` |
| Faculty (CSE Advisor) | `faculty.cse@campusflow.edu` | `Faculty@123` |
| Faculty (ECE Advisor) | `faculty.ece@campusflow.edu` | `Faculty@123` |
| Administrator | `admin@campusflow.edu` | `Admin@123` |

# canaraFlow
