# Development & Operations Guide

## Prerequisites

- **Docker & Docker Compose** (recommended for full stack: Postgres 16 + Redis 7 + Django + Celery + React)
- Or for bare-metal development:
  - Python **3.12+**
  - Node.js **22+**
  - PostgreSQL **16+** (and Redis **7+** if running Celery non-eager)

---

## Quickstart (Docker Compose)

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
docker compose up --build
```

| Service | URL / Address |
|---|---|
| Frontend (Vite) | `http://localhost:5173` |
| Backend API | `http://localhost:8000/api/v1/` |
| Swagger UI | `http://localhost:8000/api/v1/docs/` |
| Health Check | `http://localhost:8000/health/` |
| PostgreSQL | `localhost:5432` (`ems_user` / `ems_password` / `ems_db`) |
| Redis | `localhost:6379` |

Docker Compose runs `celery -A config worker -l info` with `CELERY_TASK_ALWAYS_EAGER=False` so async tasks execute against Redis.

---

## Bare-Metal Setup

### Backend
```bash
cd backend
python -m venv venv
# Linux / macOS:
source venv/bin/activate
# Windows PowerShell:
# .\venv\Scripts\Activate.ps1

pip install -r requirements.txt
cp .env.example .env
python manage.py migrate
python manage.py createsuperuser
# Optional: seed idempotent demo data (admin@ems.local, hr@ems.local, employee@ems.local)
python manage.py seed_ems_data
python manage.py runserver
```

### Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Default | Description |
|---|---|---|
| `SECRET_KEY` | `dev-only-insecure-key-change-me-in-prod` | Django secret key (≥32 bytes) — **must** be rotated in production |
| `DEBUG` | `True` | Set `False` in production to enable HSTS, SSL redirect, and secure cookies |
| `ALLOWED_HOSTS` | `localhost,127.0.0.1` | Comma-separated hostnames |
| `DATABASE_URL` | `postgres://ems_user:ems_password@localhost:5432/ems_db` | Parsed via `dj-database-url` |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173` | Comma-separated allowed frontend origins |
| `TIME_ZONE` | `UTC` | Django timezone |
| `CELERY_BROKER_URL` | `redis://localhost:6379/0` | Redis broker URL |
| `CELERY_RESULT_BACKEND` | *(same as broker)* | Celery result backend |
| `CELERY_TASK_ALWAYS_EAGER` | `True` | `True` runs tasks synchronously in dev/test; set `False` with a worker |
| `SECURE_SSL_REDIRECT` | `True` *(when `DEBUG=False`)* | Redirects HTTP → HTTPS (`/health/` is exempt) |
| `LOG_FORMAT` | `text` *(dev)* / `json` *(prod)* | Console log format (`text` or structured `json` with `request_id`) |
| `THROTTLE_RATE_AUTH_LOGIN` | `5/min` | Scoped DRF rate limit for `/api/v1/auth/login/` (also `THROTTLE_RATE_AUTH_REGISTER`, `THROTTLE_RATE_AUTH_REFRESH`, `THROTTLE_RATE_AUTH_CHANGE_PASSWORD`) |

### Frontend (`frontend/.env`)

| Variable | Default | Description |
|---|---|---|
| `VITE_API_URL` | `http://localhost:8000/api/v1` | Base URL for Axios client (`src/services/api.js`) |

---

## Testing & Linting

Run all checks locally before opening a PR (mirrors `.github/workflows/ci.yml`):

### Backend
```bash
cd backend
ruff check .
python manage.py makemigrations --check --dry-run
python manage.py check
pytest
```

### Frontend
```bash
cd frontend
npx oxlint
npm test
npm run build
```

> **Note on concurrency tests**: Row-level `select_for_update()` locking (leave approval, payroll period transitions) requires PostgreSQL to exercise true concurrent locking. CI runs `pytest` against a live `postgres:16-alpine` service container.

---

## Conventions & Workflow

- **Branching**: Always work on a `feature/<short-name>` branch; never commit directly to `main` or `develop`.
- **Migrations**: Never edit existing migration files — always add new migrations.
- **No secrets in git**: Keep `.env` untracked; update `.env.example` when introducing new variables.
- **Permission & financial tests first**: Any new endpoint or role boundary must include tests asserting `403`/`404` for unauthorized roles, and financial/leave changes must test arithmetic and lock/state invariants.
- **Production hardening**: When `DEBUG=False`, `config/settings.py` automatically enables `SECURE_PROXY_SSL_HEADER`, `SECURE_SSL_REDIRECT` (with `/health/` exempt), `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, and `SECURE_HSTS_SECONDS = 31536000` with subdomains and preload. Static files are served via WhiteNoise (`CompressedManifestStaticFilesStorage`).
