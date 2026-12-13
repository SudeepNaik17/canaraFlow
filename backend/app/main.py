from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from sqlalchemy.exc import SQLAlchemyError

from app.api import academic, assistant, auth, mentor_api, payments, placements, requests_api, teacher_academics
from app.config import get_settings
from app.database.seed import seed_database
from app.database.session import Base, SessionLocal, engine

settings = get_settings()
limiter = Limiter(key_func=get_remote_address, default_limits=["120/minute"])


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    description="College Grievance and Request Management Portal with 4 role-based portals and automatic department routing.",
    version="2.0.0",
    lifespan=lifespan,
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys([*settings.cors_origin_list, "https://canara-flow.vercel.app"])),
    allow_origin_regex=r"^(https?|capacitor|ionic)://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$|^https://.*\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(SQLAlchemyError)
async def sqlalchemy_exception_handler(request: Request, exc: SQLAlchemyError):
    return JSONResponse(
        status_code=500,
        content={"detail": "A database error occurred. Transaction rolled back."},
    )


@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "service": settings.APP_NAME,
        "database_backend": "postgresql" if settings.postgres_configured else "sqlite",
        "supabase_api_configured": settings.supabase_configured,
    }


app.include_router(auth.router)
app.include_router(requests_api.router)
app.include_router(assistant.router)
app.include_router(academic.router)
app.include_router(teacher_academics.router)
app.include_router(mentor_api.router)
app.include_router(payments.router)
app.include_router(placements.router)
