# Service Monitor

[![CI](https://github.com/zellorz/service-monitor/actions/workflows/ci.yml/badge.svg)](https://github.com/zellorz/service-monitor/actions/workflows/ci.yml)

A self-hosted uptime monitor. It checks websites and APIs on a schedule, stores the full history of every check, shows status and response times on a dashboard, and sends a Telegram alert when a service goes down or comes back up.

**Live demo:** https://monitor.gerardtorr.es <!-- TODO: confirm once DNS + HTTPS are live -->

<!-- TODO: add a screenshot of the dashboard -->
<!-- ![Dashboard](docs/images/dashboard.png) -->

## Features

- **Scheduled checks**: each service is checked at its own interval (1 to 1440 minutes), recording status code, response time and errors.
- **History and uptime**: response-time chart and uptime percentage per service, with outages visible as gaps.
- **Telegram alerts**: notifications only on state changes (up → down, down → up), never on every check.
- **Authentication and roles**: JWT login; regular users can view, admins can add, edit, delete and trigger checks.
- **REST API**: documented automatically with OpenAPI (Swagger UI at `/api/docs`).
- **Production deployment**: Docker Compose behind Caddy with automatic HTTPS, database migrations applied on startup.

## Tech stack

| Layer | Technologies |
|---|---|
| Back end | Python 3.12, FastAPI, Pydantic, SQLAlchemy 2, Alembic |
| Monitoring | httpx, APScheduler, Telegram Bot API |
| Auth | JWT (PyJWT), Argon2 password hashing (pwdlib), OAuth2 password flow |
| Database | PostgreSQL |
| Front end | React, TypeScript, Vite, Tailwind CSS, Recharts |
| Quality | pytest, respx, Ruff, GitHub Actions CI |
| Infrastructure | Docker, Docker Compose, Caddy, DigitalOcean (Ubuntu 24.04) |
| Tooling | uv, npm |

## Architecture

```mermaid
flowchart LR
    Browser -->|HTTPS| Caddy
    subgraph Server [DigitalOcean droplet · Docker Compose]
        Caddy -->|"/" static files| SPA[React build]
        Caddy -->|"/api/*"| API[FastAPI]
        API --> DB[(PostgreSQL)]
        Scheduler[APScheduler] --> API
    end
    Scheduler -->|HTTP checks| Targets[Monitored services]
    API -->|alerts| Telegram
```

- **Caddy** is the only container exposed to the internet (ports 80/443). It serves the compiled React app, forwards `/api/*` to FastAPI and obtains TLS certificates from Let's Encrypt automatically.
- **FastAPI** exposes the REST API and runs the scheduler in the same process. Every minute, the scheduler checks the services that are due, stores the result and sends an alert if the state changed.
- **PostgreSQL** is reachable only inside the Docker network. Its data lives in a named volume, so rebuilding containers does not delete it.

## Running it locally

Requirements: Docker with Docker Compose.

```bash
git clone https://github.com/zellorz/service-monitor.git
cd service-monitor
cp .env.example .env          # then edit the values (see Configuration)
docker compose -f compose.prod.yaml up -d --build
```

Open http://localhost. The API documentation is at http://localhost/api/docs.

### Creating the first admin

Register through the API (`POST /api/auth/register` in Swagger UI), then promote the user:

```bash
docker compose -f compose.prod.yaml exec db \
  psql -U monitor -d monitor -c "UPDATE users SET role = 'admin' WHERE email = 'you@example.com';"
```

New users are always created with the `user` role; there is deliberately no way to become admin through the API.

### Development mode

For development with hot reload, run only the database in Docker and the rest on the host:

```bash
docker compose up -d db
uv sync
uv run alembic upgrade head
uv run fastapi dev src/service_monitor/main.py    # API on http://localhost:8000

cd frontend
npm install
npm run dev                                       # front end on http://localhost:5173
```

The Vite dev server proxies `/api` to the API, so the browser sees a single origin, just like in production.

## Configuration

All configuration comes from environment variables (or a `.env` file). See [`.env.example`](.env.example).

| Variable | Description |
|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Database credentials |
| `JWT_SECRET_KEY` | Secret used to sign tokens, at least 32 characters (`openssl rand -hex 32`) |
| `TELEGRAM_BOT_TOKEN` | Telegram bot token (optional, alerts are skipped without it) |
| `TELEGRAM_CHAT_IDS` | Comma-separated chat IDs that receive alerts |
| `SCHEDULER_ENABLED` | `false` disables the scheduler, e.g. for local development next to a running server |
| `SITE_ADDRESS` | Production domain for Caddy (e.g. `monitor.example.com`); empty serves plain HTTP on port 80 |

## API overview

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Create a user |
| `POST` | `/auth/login` | Public | Get a JWT access token |
| `GET` | `/auth/me` | User | Current user |
| `GET` | `/services` | User | List services with their latest check |
| `POST` | `/services` | Admin | Add a service |
| `GET` | `/services/{id}` | User | Get a service |
| `PATCH` | `/services/{id}` | Admin | Update a service |
| `DELETE` | `/services/{id}` | Admin | Delete a service and its history |
| `POST` | `/services/{id}/check` | Admin | Run a check now |
| `GET` | `/services/{id}/checks` | User | Check history |
| `GET` | `/health` | Public | API and database status |

In production, all endpoints are served under the `/api` prefix.

## Tests and CI

```bash
docker compose up -d db
uv run pytest
uv run ruff check
uv run ruff format --check
```

- Tests run against a real PostgreSQL database. Each test runs inside a transaction that is rolled back afterwards, so tests are isolated and leave no data behind.
- External HTTP calls are mocked with respx, so the suite does not depend on the network.
- GitHub Actions runs linting, formatting checks and the full test suite on every push and pull request, with a PostgreSQL service container.

## Project structure

```
src/service_monitor/
├── api/            # Routers and dependencies (auth, services, health)
├── core/           # Settings, database session, security (JWT, hashing)
├── models/         # SQLAlchemy models
├── schemas/        # Pydantic schemas (request/response validation)
├── monitoring/     # Checker, scheduler and Telegram alerts
└── main.py         # Application entry point
migrations/         # Alembic migrations
tests/              # pytest suite
frontend/           # React + TypeScript app, Caddyfile and its Dockerfile
compose.yaml        # Development: API + database
compose.prod.yaml   # Production: database + API + Caddy
```

## Design decisions

- **Alerts only on state changes.** Notifying on every failed check would flood the chat during an outage; one alert when it starts and one when it ends is what matters.
- **One scheduler tick instead of one job per service.** A single job runs every minute and checks the services that are due. Adding, editing or deleting a service needs no rescheduling.
- **The API is the only way in.** All data goes through Pydantic validation and role checks. Writing directly to the database skips both, so it is reserved for one-off admin tasks.
- **Same origin in development and production.** The Vite proxy and Caddy both put the API under `/api`, which avoids CORS configuration and keeps the front-end code identical in both environments.
- **Secrets stay out of Git.** Configuration comes from environment variables; production uses its own generated secrets.

## Roadmap

- Per-user services (multi-tenancy), so anyone can sign up and monitor their own sites
- Registration safeguards: rate limiting, password length limits, CAPTCHA
- Edit services from the front end
- Data retention policy for old checks
- Confirmation before alerting (e.g. two consecutive failures) to avoid false positives
- TCP checks for non-HTTP services (e.g. game servers)
- Continuous deployment from GitHub Actions
- Custom visual design

## Author

Gerard Torres · [GitHub](https://github.com/zellorz)
