import json
import math
import re
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import pymupdf
from sqlalchemy.orm import Session

from app.config import KNOWLEDGE_BASE_DIR, get_settings
from app.models.models import InstitutionalDocument

settings = get_settings()

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does",
    "for", "from", "how", "i", "in", "is", "it", "may", "my", "of", "on",
    "or", "should", "that", "the", "their", "there", "these", "this", "to",
    "what", "when", "where", "which", "who", "will", "with", "you", "your",
}


def _tokenize(text: str) -> list[str]:
    words = re.findall(r"[a-z0-9]{2,}", text.lower())
    return [w for w in words if w not in STOPWORDS]


def extract_text_from_file(file_path: Path) -> str:
    suffix = file_path.suffix.lower()
    if suffix == ".pdf":
        doc = pymupdf.open(str(file_path))
        pages = []
        for page_num, page in enumerate(doc, start=1):
            txt = page.get_text("text").strip()
            if txt:
                pages.append(f"[Page {page_num}]\n{txt}")
        doc.close()
        return "\n\n".join(pages)
    return file_path.read_text(encoding="utf-8", errors="ignore")


def chunk_document_text(text: str, title: str, doc_code: str) -> list[dict[str, Any]]:
    """Split markdown or plain text into section-aware semantic chunks."""
    lines = text.splitlines()
    chunks: list[dict[str, Any]] = []
    current_section = "General Overview"
    buffer: list[str] = []

    def flush_buffer():
        content = "\n".join(buffer).strip()
        if len(content) >= 30:
            chunks.append(
                {
                    "chunk_index": len(chunks),
                    "doc_code": doc_code,
                    "title": title,
                    "section": current_section,
                    "text": content,
                }
            )
        buffer.clear()

    for line in lines:
        stripped = line.strip()
        if stripped.startswith("#"):
            flush_buffer()
            current_section = stripped.lstrip("#").strip() or current_section
        elif stripped == "" and len("\n".join(buffer)) > 480:
            flush_buffer()
        else:
            if stripped:
                buffer.append(stripped)

    flush_buffer()
    if not chunks and text.strip():
        chunks.append(
            {
                "chunk_index": 0,
                "doc_code": doc_code,
                "title": title,
                "section": "Document Content",
                "text": text.strip()[:1500],
            }
        )
    return chunks


def _compute_gemini_embedding(text: str) -> list[float] | None:
    if not settings.gemini_configured:
        return None
    try:
        from google import genai

        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        resp = client.models.embed_content(
            model=settings.GEMINI_EMBEDDING_MODEL,
            contents=text[:3000],
        )
        if resp and resp.embeddings:
            return list(resp.embeddings[0].values)
    except Exception:
        return None
    return None


def _cosine_dense(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


def index_document_record(
    db: Session,
    *,
    title: str,
    doc_code: str,
    category: str,
    filename: str,
    file_path: str,
    file_type: str,
    content_text: str,
    uploaded_by_user_id: int | None = None,
) -> InstitutionalDocument:
    chunks = chunk_document_text(content_text, title=title, doc_code=doc_code)
    if settings.gemini_configured:
        for ch in chunks:
            emb = _compute_gemini_embedding(f"{ch['title']} - {ch['section']}\n{ch['text']}")
            if emb:
                ch["embedding"] = emb

    existing = db.query(InstitutionalDocument).filter(InstitutionalDocument.doc_code == doc_code).first()
    now = datetime.now(timezone.utc)
    if existing:
        existing.title = title
        existing.category = category
        existing.filename = filename
        existing.file_path = file_path
        existing.file_type = file_type
        existing.content_text = content_text
        existing.chunks_json = json.dumps(chunks)
        existing.indexed_at = now
        db.flush()
        return existing

    doc = InstitutionalDocument(
        title=title,
        doc_code=doc_code,
        category=category,
        filename=filename,
        file_path=file_path,
        file_type=file_type,
        content_text=content_text,
        chunks_json=json.dumps(chunks),
        uploaded_by_user_id=uploaded_by_user_id,
        indexed_at=now,
    )
    db.add(doc)
    db.flush()
    return doc


def sync_default_knowledge_base(db: Session) -> None:
    """Index initial markdown/pdf documents from knowledge_base/ if not yet stored."""
    if not KNOWLEDGE_BASE_DIR.exists():
        return

    meta_map = {
        "leave_policy.md": ("Institutional Student Leave and Attendance Policy", "POL-ACAD-2026-01", "Academic Policy"),
        "certificate_issuance_policy.md": ("Certificate Issuance and Verification Policy", "POL-ADMIN-2026-02", "Registrar Policy"),
        "complaint_grievance_redressal_policy.md": ("Institutional Grievance and Complaint Redressal Policy", "POL-OPS-2026-03", "Operations Policy"),
        "fee_and_scholarship_guidelines.md": ("Fee Structure and Scholarship Inquiry Guidelines", "POL-FIN-2026-04", "Finance Policy"),
    }

    for path in sorted(KNOWLEDGE_BASE_DIR.iterdir()):
        if not path.is_file() or path.suffix.lower() not in {".md", ".txt", ".pdf"}:
            continue
        default_title = path.stem.replace("_", " ").title()
        default_code = f"DOC-{path.stem.upper()[:18]}"
        title, doc_code, category = meta_map.get(path.name, (default_title, default_code, "Policy"))

        exists = db.query(InstitutionalDocument).filter(InstitutionalDocument.doc_code == doc_code).first()
        if exists:
            continue
        text = extract_text_from_file(path)
        index_document_record(
            db,
            title=title,
            doc_code=doc_code,
            category=category,
            filename=path.name,
            file_path=str(path),
            file_type=path.suffix.lstrip(".").lower(),
            content_text=text,
        )


def retrieve_relevant_chunks(db: Session, question: str, top_k: int = 3) -> list[dict[str, Any]]:
    docs = db.query(InstitutionalDocument).all()
    all_chunks: list[dict[str, Any]] = []
    for doc in docs:
        try:
            chunks = json.loads(doc.chunks_json or "[]")
            for ch in chunks:
                ch["document_id"] = doc.id
                all_chunks.append(ch)
        except json.JSONDecodeError:
            continue

    if not all_chunks:
        return []

    query_tokens = _tokenize(question)
    if not query_tokens:
        return []

    # Try dense Gemini embedding retrieval if chunks have embeddings
    query_emb = _compute_gemini_embedding(question) if settings.gemini_configured else None
    if query_emb and all("embedding" in ch for ch in all_chunks):
        scored = []
        for ch in all_chunks:
            sim = _cosine_dense(query_emb, ch["embedding"])
            if sim >= 0.45:
                scored.append({**ch, "score": round(sim, 4)})
        scored.sort(key=lambda x: x["score"], reverse=True)
        return scored[:top_k]

    # Deterministic TF-IDF cosine similarity retrieval over indexed institutional chunks
    corpus_tokens = [_tokenize(f"{ch['title']} {ch['section']} {ch['text']}") for ch in all_chunks]
    n_docs = len(corpus_tokens)
    df: Counter[str] = Counter()
    for tokens in corpus_tokens:
        for tok in set(tokens):
            df[tok] += 1

    def tfidf_vec(tokens: list[str]) -> dict[str, float]:
        tf = Counter(tokens)
        vec: dict[str, float] = {}
        for tok, count in tf.items():
            idf = math.log((n_docs + 1) / (df.get(tok, 0) + 1)) + 1.0
            vec[tok] = (1.0 + math.log(count)) * idf
        return vec

    q_vec = tfidf_vec(query_tokens)
    q_norm = math.sqrt(sum(v * v for v in q_vec.values()))
    if q_norm == 0:
        return []

    scored_results: list[dict[str, Any]] = []
    q_set = set(query_tokens)
    for ch, d_tokens in zip(all_chunks, corpus_tokens):
        overlap = q_set.intersection(d_tokens)
        if not overlap:
            continue
        d_vec = tfidf_vec(d_tokens)
        d_norm = math.sqrt(sum(v * v for v in d_vec.values()))
        if d_norm == 0:
            continue
        dot = sum(q_vec.get(t, 0.0) * d_vec.get(t, 0.0) for t in overlap)
        sim = dot / (q_norm * d_norm)
        # Require meaningful lexical overlap and similarity score to prevent hallucinated matches
        if sim >= 0.14 and len(overlap) >= 1:
            scored_results.append(
                {
                    "document_id": ch.get("document_id"),
                    "doc_code": ch.get("doc_code"),
                    "title": ch.get("title"),
                    "section": ch.get("section"),
                    "text": ch.get("text"),
                    "score": round(sim, 4),
                }
            )

    scored_results.sort(key=lambda x: x["score"], reverse=True)
    return scored_results[:top_k]


def answer_knowledge_query(db: Session, question: str) -> dict[str, Any]:
    """Knowledge Retrieval Agent (RAG): strictly grounded answers or explicit refusal."""
    start = time.perf_counter()
    matches = retrieve_relevant_chunks(db, question, top_k=3)
    mode = "deterministic_fallback"

    if not matches:
        if settings.llm_configured:
            from app.services.llm_client import INSTITUTIONAL_SYSTEM_PROMPT, generate_llm_text

            prompt = (
                "No matching policy document excerpt was found in the local index for the following user message.\n"
                "If the question is related to institutional workflows (leave, fees, documents, attendance, "
                "academics, mentoring, or campus operations), provide a concise, helpful institutional answer "
                "and remind them they can also submit a formal request in the portal or contact their department.\n"
                "If the question is NOT related to the college or institution, politely refuse.\n\n"
                f"User message: {question}"
            )
            answer_text, llm_mode = generate_llm_text(prompt, system_prompt=INSTITUTIONAL_SYSTEM_PROMPT)
            if answer_text and llm_mode:
                duration_ms = int((time.perf_counter() - start) * 1000)
                return {
                    "found": True,
                    "answer": answer_text,
                    "sources": [],
                    "execution_mode": llm_mode,
                    "duration_ms": duration_ms,
                }

        duration_ms = int((time.perf_counter() - start) * 1000)
        return {
            "found": False,
            "answer": (
                "I could not find relevant information in the institutional knowledge base to answer this question. "
                "Please check with your department office or upload the relevant policy document to the Institutional Knowledge Base."
            ),
            "sources": [],
            "execution_mode": mode,
            "duration_ms": duration_ms,
        }

    sources = [
        {
            "doc_code": m["doc_code"],
            "title": m["title"],
            "section": m["section"],
            "score": m["score"],
            "excerpt": m["text"][:280] + ("..." if len(m["text"]) > 280 else ""),
        }
        for m in matches
    ]

    if settings.llm_configured:
        try:
            from app.services.llm_client import generate_llm_text

            context_block = "\n\n".join(
                f"[{m['doc_code']} | {m['title']} | Section: {m['section']}]\n{m['text']}"
                for m in matches
            )
            prompt = (
                "You are the CampusFlow AI Knowledge Retrieval Agent. "
                "Answer the user's institutional policy question using ONLY the provided context excerpts below. "
                "Cite document codes (e.g. POL-ACAD-2026-01). "
                "If the context does not contain the answer, clearly state that the policy documents do not specify it. "
                "Do not invent rules.\n\n"
                f"Context:\n{context_block}\n\n"
                f"Question: {question}"
            )
            answer_text, llm_mode = generate_llm_text(prompt)
            if answer_text and llm_mode:
                duration_ms = int((time.perf_counter() - start) * 1000)
                return {
                    "found": True,
                    "answer": answer_text,
                    "sources": sources,
                    "execution_mode": llm_mode,
                    "duration_ms": duration_ms,
                }
        except Exception:
            pass

    # Grounded deterministic synthesis from retrieved policy sections
    top = matches[0]
    bullet_lines = []
    for m in matches:
        cleaned = re.sub(r"\s+", " ", m["text"]).strip()
        bullet_lines.append(f"- **{m['title']} ({m['doc_code']} - {m['section']})**: {cleaned}")

    answer_text = (
        f"Based on **{top['title']}** (`{top['doc_code']}`), here are the relevant institutional policy details:\n\n"
        + "\n".join(bullet_lines)
    )
    duration_ms = int((time.perf_counter() - start) * 1000)
    return {
        "found": True,
        "answer": answer_text,
        "sources": sources,
        "execution_mode": mode,
        "duration_ms": duration_ms,
    }
