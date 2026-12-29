import time
from collections import defaultdict
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.v1 import admin, auth, chat, creator, enterprise, marketplace, payments
from app.core.config import settings
from app.core.database import AsyncSessionLocal, init_db
from app.services.seed import seed_database


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    if settings.auto_seed:
        async with AsyncSessionLocal() as session:
            await seed_database(session)
    yield


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description="AgentHub — Global Multi-Vendor AI Agent Marketplace API",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.parsed_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Simple in-memory sliding-window rate limiter per IP (swap for Redis in multi-replica prod)
_rate_buckets: dict[str, list[float]] = defaultdict(list)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    client_ip = request.client.host if request.client else "unknown"
    now = time.time()
    window = [t for t in _rate_buckets[client_ip] if now - t < 60.0]
    if len(window) >= settings.rate_limit_requests_per_minute:
        return JSONResponse(
            status_code=429,
            content={"detail": "Rate limit exceeded. Please try again shortly."},
        )
    window.append(now)
    _rate_buckets[client_ip] = window

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


@app.get("/health")
async def health_check():
    return {
        "status": "ok",
        "service": settings.app_name,
        "database_dialect": "postgresql" if settings.is_postgres else "sqlite",
        "payment_mode": settings.payment_mode,
        "ai_mode": settings.ai_mode,
    }


prefix = settings.api_prefix
app.include_router(auth.router, prefix=prefix)
app.include_router(marketplace.router, prefix=prefix)
app.include_router(chat.router, prefix=prefix)
app.include_router(payments.router, prefix=prefix)
app.include_router(creator.router, prefix=prefix)
app.include_router(admin.router, prefix=prefix)
app.include_router(enterprise.router, prefix=prefix)
