# Production Deployment Guide

This guide covers deploying the Employee Management System (Django + DRF backend, Celery worker, PostgreSQL 16, Redis 7, and React Vite frontend).

---

## Target Topology

```mermaid
flowchart LR
    CDN["Frontend Static Host (Vercel / Netlify / Nginx)"] -->|HTTPS API calls| Web["Backend Web Service (Gunicorn + Django)"]
    Web --> PG["Managed PostgreSQL 16"]
    Web --> Redis["Managed Redis 7"]
    Worker["Celery Worker Service"] --> Redis
    Worker --> PG
```

- **Backend Web**: WSGI server (`gunicorn config.wsgi:application --workers 3`) running as a non-root user in `backend/Dockerfile` with `collectstatic` baked in for **WhiteNoise**.
- **Celery Worker**: Separate background process running `celery -A config worker -l info` against the same `DATABASE_URL` and `CELERY_BROKER_URL`.
- **Frontend**: Multi-stage `frontend/Dockerfile` (`production` target) builds `frontend/dist/` and serves it via **Nginx** (`frontend/nginx.conf`) with SPA `try_files $uri $uri/ /index.html` fallback.

### Production Docker Compose

Run the full production-configured stack locally or on a single VM using `docker-compose.prod.yml`:

```bash
SECRET_KEY="<32+-char-random-secret>" \
POSTGRES_PASSWORD="<strong-db-password>" \
SECURE_SSL_REDIRECT="False" \
docker compose -f docker-compose.prod.yml up --build -d
```

Set `SECURE_SSL_REDIRECT="True"` when terminating HTTPS at a reverse proxy/load balancer.

---

## Required Production Environment Variables

### Backend (Web & Celery Worker)

| Variable | Example / Requirement |
|---|---|
| `SECRET_KEY` | High-entropy random string (minimum 32 chars; startup fails if missing/default/short when `DEBUG=False`) |
| `DEBUG` | `False` |
| `ALLOWED_HOSTS` | `api.example.com` (comma-separated) |
| `DATABASE_URL` | `postgres://<user>:<password>@<host>:5432/<db>?sslmode=require` |
| `CORS_ALLOWED_ORIGINS` | `https://app.example.com` (comma-separated, no trailing slash) |
| `CSRF_TRUSTED_ORIGINS` | `https://api.example.com,https://app.example.com` (comma-separated, optional) |
| `TIME_ZONE` | `UTC` (or organization timezone) |
| `CELERY_BROKER_URL` | `redis://<host>:6379/0` (or `rediss://...` with TLS) |
| `CELERY_RESULT_BACKEND` | Same as `CELERY_BROKER_URL` |
| `REDIS_CACHE_URL` | Optional override for distributed Redis cache/throttling (defaults to `CELERY_BROKER_URL` when `CELERY_TASK_ALWAYS_EAGER=False`) |
| `CELERY_TASK_ALWAYS_EAGER` | `False` |
| `SECURE_SSL_REDIRECT` | `True` (default when `DEBUG=False`; `/health/` is exempt) |
| `LOG_FORMAT` | `json` (default when `DEBUG=False`; `text` in local dev) |
| `THROTTLE_RATE_AUTH_LOGIN` | `5/min` (optional override for login/register/password-change scopes) |

### Frontend (Build-Time)

| Variable | Example |
|---|---|
| `VITE_API_URL` | `https://api.example.com/api/v1` |
| `VITE_DEMO_MODE` | `false` (`true` enables one-click demo credential fill on the sign-in page) |

---

## Free-Tier Live Deployment (Vercel + Render + Neon)

Deploy a live portfolio or staging environment at zero cost using **Neon** (PostgreSQL), **Render** (Docker backend), and **Vercel** (React SPA):

1. **Database (Neon):** Create a free PostgreSQL 16 database on Neon and copy the pooled connection string (`postgresql://...?sslmode=require`).
2. **Backend (Render via `render.yaml`):**
   - Connect the repository as a Render Blueprint (`render.yaml` defines `ems-backend` using `backend/Dockerfile`, `plan: free`, `healthCheckPath: /health/`).
   - Provide the `sync: false` secrets in the Render dashboard:
     - `SECRET_KEY` (32+ random characters)
     - `ALLOWED_HOSTS` (`ems-backend.onrender.com`, or your custom API domain)
     - `DATABASE_URL` (your Neon connection string)
     - `CORS_ALLOWED_ORIGINS` (`https://<your-vercel-app>.vercel.app`)
     - `CSRF_TRUSTED_ORIGINS` (`https://<your-vercel-app>.vercel.app,https://<your-render-app>.onrender.com`)
   - On startup, `render.yaml` runs migrations, executes `seed_ems_data --force` (idempotent demo accounts: `admin@ems.local`, `hr@ems.local`, `employee@ems.local`), and boots Gunicorn (`--workers 2`).
3. **Frontend (Vercel):**
   - Import the repository in Vercel with **Root Directory** set to `frontend` (`frontend/vercel.json` configures SPA rewrites and security headers).
   - Set environment variables:
     - `VITE_API_URL=https://<your-render-app>.onrender.com/api/v1`
     - `VITE_DEMO_MODE=true` (keep `false` for non-demo production deployments).
   - Note: Render free-tier web services sleep after 15 minutes of inactivity (~30–50s cold start on first request).

---

## Automatic Security Hardening (`DEBUG=False`)

When `DEBUG=False`, `backend/config/settings.py` automatically enables:
- `SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")`
- `SECURE_SSL_REDIRECT = True` (with `^health/$` exempt for load-balancer health probes)
- `SESSION_COOKIE_SECURE = True` and `CSRF_COOKIE_SECURE = True`
- `SECURE_HSTS_SECONDS = 31536000` (1 year), `SECURE_HSTS_INCLUDE_SUBDOMAINS = True`, `SECURE_HSTS_PRELOAD = True`
- `WhiteNoiseMiddleware` with `CompressedManifestStaticFilesStorage`
- `SECRET_KEY` length/default guard (raises `ImproperlyConfigured` if missing, dev fallback, or `< 32` chars)
- `REST_FRAMEWORK["DEFAULT_RENDERER_CLASSES"] = ("rest_framework.renderers.JSONRenderer",)` (Browsable API disabled)
- `SPECTACULAR_SETTINGS["SERVE_PERMISSIONS"] = ["rest_framework.permissions.IsAuthenticated"]`
- Distributed `RedisCache` when `REDIS_CACHE_URL` is set or `CELERY_TASK_ALWAYS_EAGER=False` (shared DRF throttle counters across Gunicorn workers)

---

## Release Checklist

1. **Pre-deploy**
   - Verify CI is green (`ruff check .`, `manage.py check`, `pytest`, `npx oxlint`, `npm run build`).
   - Run `python manage.py check --deploy` with production env vars to confirm zero security warnings.
2. **Database & Static Assets**
   - Run `python manage.py migrate --noinput` before switching traffic.
   - Run `python manage.py collectstatic --noinput`.
3. **Bootstrap Initial Admin (First Deploy Only)**
   - Run `python manage.py createsuperuser` — `UserManager.create_superuser()` automatically sets `role = "admin"`.
4. **Post-deploy Smoke Checks**
   - `GET https://<api-host>/health/` → `200 OK` with `{"status": "ok", "database": "ok", "redis": "ok"}` (or `"redis": "skipped"` when `CELERY_TASK_ALWAYS_EAGER=True`), plus an `X-Request-ID` response header.
   - `GET https://<api-host>/api/v1/docs/` → OpenAPI Swagger UI loads.
   - Confirm Celery worker is connected to Redis and processing `notify_period_processed_task`.
   - Log in via the frontend as Admin, HR, and Employee to verify JWT auth, CORS (`Content-Disposition` exposed for CSV/PDF downloads), and role redirects.
