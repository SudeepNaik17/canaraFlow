import httpx

from app.config import get_settings

INSTITUTIONAL_SYSTEM_PROMPT = (
    "You are the CampusFlow Institutional AI Assistant for Canara Engineering College (CEC). "
    "For simple greetings (like hi/hello), greet the user warmly and briefly offer help with "
    "institutional matters. "
    "Your scope is strictly limited to institutional purposes: college policies, academics, "
    "attendance rules, examinations, leave/OD requests, fee issues, scholarships, official "
    "certificates, faculty/HOD/admin workflows, mentoring, and campus operations. "
    "If a user asks about anything outside institutional or campus matters (such as general trivia, "
    "entertainment, sports, external coding/homework, or unrelated personal topics), politely refuse "
    "and explain that you are restricted to institutional assistance only."
)


def generate_llm_text(
    prompt: str,
    system_prompt: str | None = INSTITUTIONAL_SYSTEM_PROMPT,
) -> tuple[str | None, str | None]:
    """Generate text using Groq (preferred when configured) or Gemini.

    Returns (text, execution_mode) or (None, None) when no LLM key is configured
    or the upstream call fails.
    """
    settings = get_settings()

    if settings.groq_configured:
        try:
            messages: list[dict[str, str]] = []
            if system_prompt:
                messages.append({"role": "system", "content": system_prompt})
            messages.append({"role": "user", "content": prompt})

            with httpx.Client(timeout=20.0) as client:
                resp = client.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers={
                        "Authorization": f"Bearer {settings.GROQ_API_KEY.strip()}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": settings.GROQ_MODEL,
                        "messages": messages,
                        "temperature": 0.2,
                    },
                )
                resp.raise_for_status()
                data = resp.json()
                text = (
                    data.get("choices", [{}])[0]
                    .get("message", {})
                    .get("content", "")
                    .strip()
                )
                if text:
                    return text, "groq"
        except Exception:
            pass

    if settings.gemini_configured:
        try:
            from google import genai

            full_prompt = f"{system_prompt}\n\n{prompt}" if system_prompt else prompt
            client = genai.Client(api_key=settings.GEMINI_API_KEY)
            resp = client.models.generate_content(model=settings.GEMINI_MODEL, contents=full_prompt)
            if resp and resp.text:
                return resp.text.strip(), "gemini"
        except Exception:
            pass

    return None, None
