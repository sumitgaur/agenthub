# AgentHub — The Global AI Agent Marketplace

Production-grade multi-vendor AI Agent Marketplace built end-to-end with **Next.js (App Router, React, TypeScript, Tailwind CSS)**, **Python FastAPI**, and **PostgreSQL** (with zero-config SQLite support for local dev/testing).

> **Discover AI. Delegate Work. Unlock Possibilities.**

---

## Architecture Overview

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 15, React 19, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons |
| Backend API | Python 3.12, FastAPI, SQLAlchemy 2.0 (async), Pydantic v2, Alembic |
| Database | PostgreSQL 16 (production default via `asyncpg` & Docker Compose) · SQLite (`aiosqlite`) for local dev/tests |
| Auth & Security | JWT Access + Rotating Refresh Tokens, Argon2 password hashing, RBAC (`customer`, `creator`, `admin`, `enterprise`), strict tenant isolation, prompt-injection guardrails |
| Payments & Ledger | Razorpay / Razorpay Route adapter with HMAC-SHA256 verification, idempotency keys, configurable **85% / 15%** revenue split, GST (18%), processing fee (2%), and **immutable append-only financial ledger** |
| AI Execution Engine | Controlled config-based builder (no arbitrary uploaded code), keyword RAG retrieval over knowledge sources, approved server-side tools, healthcare safety disclaimers, token/credit/daily-limit metering, optional live OpenAI & Gemini API adapters |

---

## Quick Start (Docker Compose — PostgreSQL + FastAPI + Next.js)

```bash
docker compose up --build
```

- **Frontend:** http://localhost:3000
- **Backend API & Swagger Docs:** http://localhost:8000/docs
- **PostgreSQL 16:** `localhost:5432`

---

## Local Development (Without Docker)

### 1. Backend (FastAPI)

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate      # Windows
pip install -r requirements.txt
copy .env.example .env      # Set DATABASE_URL to PostgreSQL or SQLite for local dev
uvicorn app.main:app --reload --port 8000
```

Run end-to-end backend tests:

```bash
cd backend
pytest -v
```

Run Alembic migrations against PostgreSQL:

```bash
cd backend
alembic revision --autogenerate -m "initial schema"
alembic upgrade head
```

### 2. Frontend (Next.js)

```bash
cd frontend
npm install
npm run dev
```

---

## Seeded Demo Accounts (One-Click on `/login`)

| Role | Email | Password | Capabilities |
| --- | --- | --- | --- |
| **Customer** | `customer@agenthub.in` | `CustomerPass123!` | Browse, Try Demo, Subscribe, Credits, Chat, Invoices, Refunds |
| **Creator** | `creator@agenthub.in` | `CreatorPass123!` | Agent Builder, Knowledge Base, Tools, 85% Earnings Ledger, KYC, Payouts |
| **Admin** | `admin@agenthub.in` | `AdminPass123!` | Moderation Queue, KYC Review, Ledger & CSV Export, Commissions, Refunds, Audit Logs |
| **Enterprise** | `enterprise@agenthub.in` | `EnterprisePass123!` | Organization Seats, Team Member Management, Shared Subscriptions |

---

## Project Structure

```text
├── docker-compose.yml
├── backend/
│   ├── alembic/ & alembic.ini      # PostgreSQL migrations
│   ├── app/
│   │   ├── api/v1/                 # auth, marketplace, chat, payments, creator, admin, enterprise
│   │   ├── core/                   # config, security (JWT/Argon2/HMAC), database, RBAC deps
│   │   ├── models/entities.py      # Full 26-table relational schema
│   │   ├── schemas/schemas.py      # Typed Pydantic v2 contracts
│   │   └── services/               # economics, payments, ai_engine, seed
│   └── tests/test_e2e_flow.py      # Full lifecycle E2E test suite
└── frontend/
    └── src/
        ├── app/                    # /, /agents, /agents/[slug], /chat/[agentSlug], /dashboard, /creator, /admin, /enterprise, /login, /register
        ├── components/             # Navbar, Footer, AgentCard, AuthProvider, CheckoutModal, AgentBuilderForm
        └── lib/                    # api client (silent JWT refresh), types, INR formatters
```

---

## Production Integration Checklist

1. **PostgreSQL:** Point `DATABASE_URL` to managed PostgreSQL 16 (RDS / Cloud SQL / Supabase Postgres) and run `alembic upgrade head`.
2. **Razorpay / Razorpay Route:** Set `PAYMENT_MODE=razorpay`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` after completing marketplace compliance and Route approval.
3. **Live AI Providers:** Set `AI_MODE=live` and configure `OPENAI_API_KEY` and/or `GEMINI_API_KEY` (keys stay strictly server-side).
4. **Secrets & Rate Limiting:** Replace `JWT_SECRET_KEY` and `SECRET_ENCRYPTION_KEY` with strong random secrets and swap the in-memory rate limiter for Redis in multi-replica deployments.
