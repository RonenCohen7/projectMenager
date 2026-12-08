# projectMenager — Project Context Briefing

**Repo:** https://github.com/RonenCohen7/projectMenager  
**Local checkout (this machine):** `/Users/ronencohen/Library/Mobile Documents/com~apple~CloudDocs/Desktop/project/projectPlaneMaytal/progect/projectmenager`  
**Default branch:** `main`  
**Document purpose:** Durable end-to-end briefing for agents and humans. Read-only mapping; do not treat this file as authorization to change production.

---

## 1. Purpose

Hebrew RTL internal app (**MT-Project**) for a learning department to manage:

- Projects and leads (pipeline → delivery)
- Clients, team assignment, meeting logs, tasks/stages
- Kanban board, status meeting view, invoices
- Work plan, important info, hiring pipeline, staff load map

Target: desktop (13–15″), Hebrew UI. Brand label in UI: **MT-Project**.

---

## 2. Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite 7, MUI 7 (RTL + Emotion), Redux Toolkit, React Router 7, Axios, Dayjs (he), react-hook-form, react-toastify |
| Backend | Node.js 22, Express 5, TypeScript (CommonJS build), mysql2, jsonwebtoken, cookie-parser, cors, helmet, express-rate-limit, nodemailer, sanitize-html, dotenv |
| Database | MySQL 8 (`utf8mb4` / `utf8mb4_unicode_ci`), DB name `project_manager` |
| Packaging | Docker Compose: `mysql` + `backend` + `frontend` (nginx serving SPA + `/api` proxy) |
| Auth | Passwordless email OTP (6 digits, 10 min) → JWT (~12h) in **httpOnly** cookie `accessToken` |
| Realtime | Server-Sent Events (`GET /api/live`) — push resource-change hints; clients refetch |

---

## 3. Architecture

```
Browser (Hebrew RTL SPA)
    │  cookie credentials + X-Requested-With + X-Client-Id
    ▼
nginx (frontend container) ── static /pm or / ──► React build
    │  /api (and /pm/api) proxy
    ▼
Express API (backend container :4000)
    │  mysql2 pool
    ▼
MySQL 8 (pm-mysql volume)
```

**Request flow (prod):** Caddy (or standalone TLS) → nginx → Express → MySQL.  
**Dev:** Vite (`VITE_PORT`, default example 5291) proxies `/api` → backend (`PORT`, example 4321).

**Backend layering:** `controllers` → `services` → `dal` (parameterized SQL) + `models` / `enum` / `middleware` / `utils`.  
**Frontend layering:** `layout-area` (shell, menu, routing) + feature `*-area` folders; `service/*` call API; Redux `auth` + `data`; shared models under `components/models`.

**Live updates:** After successful mutating requests, backend middleware broadcasts `{ resource, origin }` over SSE. Frontend `liveService` reloads only that resource into Redux (and ignores echo for own tab via `X-Client-Id`).

---

## 4. Main folders and entry points

```
projectmenager/
├── README.md                 # Hebrew ops/security guide
├── .env.example              # Compose / production env template
├── docker-compose.yml        # mysql + backend + frontend
├── docker-compose.tls.yml    # optional HTTPS on frontend container
├── dataBase/
│   ├── 01-init.sql           # schema (runs on first MySQL volume)
│   ├── 02-seed.sql           # legacy import (gitignored; may exist locally)
│   └── 03-user-logins.sql    # team email/role UPDATEs (not auto-run by Compose)
├── BackEnd/
│   ├── Dockerfile            # node:22-alpine → dist/app.js as USER node
│   ├── .env.example          # local/dev ports & secrets
│   └── src/
│       ├── app.ts            # **API entry** — middleware, routers, listen
│       ├── controllers/      # HTTP routes under /api/*
│       ├── services/         # business logic + SQL
│       ├── models/           # DTOs / domain shapes
│       ├── middleware/       # auth, roles, CSRF, rate limit, errors
│       ├── enum/enum.ts      # shared enums
│       └── utils/            # app-config, dal, sanitize, security-log
└── FrontEnd/
    ├── Dockerfile            # multi-stage: Vite build → nginx:1.27
    ├── vite.config.ts        # dev server + /api proxy
    ├── nginx/
    │   ├── http.conf         # **current default**: path deploy under /pm
    │   ├── app-locations.conf# root-path /api + SPA (used by tls.conf)
    │   ├── tls.conf          # HTTPS + redirect + HSTS
    │   └── security-headers.conf
    └── src/
        ├── main.tsx          # **SPA entry** — Redux, MUI RTL, axios, router
        └── components/       # areas, redux, service, models, utils
```

### Backend routers (all under `/api`)

| Area | Paths (representative) |
|---|---|
| Health | `GET /api/health` |
| Live | `GET /api/live` (SSE, auth) |
| Auth | `POST .../auth/request-code`, `verify-code`, `GET .../me`, `POST .../logout` |
| Users | CRUD + `PUT .../users/:id/projects` (admin) |
| Clients | CRUD (admin/manager; delete admin) |
| Projects | list/get; create/update/convert/invoice/members/load (privileged); delete admin; status/stages/updates for members |
| Tasks | list/add/update/done/delete |
| Plan / info / hiring / settings heat | as role-gated in controllers |

### Frontend routes (`routing.tsx`)

| Path | Access |
|---|---|
| `/`, `/login` | public |
| `/projects`, `/hours`, `/leads`, `/done`, `/meeting`, `/board`, `/tasks`, `/agenda`, `/plan`, `/info` | authenticated |
| `/clients` | admin + manager |
| `/invoices`, `/staff`, `/load-map`, `/users` | admin only |

---

## 5. Data model (MySQL)

Core tables from `dataBase/01-init.sql`:

| Table | Role |
|---|---|
| `users` | `role` enum `admin\|manager\|employee`; `job_percent`; `is_active`; `token_version` (JWT revocation) |
| `clients` | Client org + contact |
| `projects` | `kind` `project\|lead`; status/phase/urgency; hours; invoice fields; FK client/creator |
| `project_members` | Membership + `member_role` + `load_level` — **employee visibility boundary** |
| `project_stages` | In-project stages (kanban-ish) |
| `project_updates` | Meeting / status log |
| `tasks` | Standalone or project/update-linked tasks |
| `work_plan` | Department plan items |
| `info_items` | Pinned knowledge |
| `hiring` | Hiring pipeline |
| `settings` | JSON bag; seed key `heat` (week hours + load % levels) |

**Startup migrations (app code, not SQL files):** `userService.ensureSchema()` may `ALTER TABLE users ADD token_version`; `ensureAdmin()` creates first admin from `ADMIN_EMAIL` if missing.

**Seed:** `02-seed.sql` is intentionally **not** in git (`.gitignore`). Local copies may exist. `03-user-logins.sql` sets T-more team emails/roles by `id_user` — apply manually when needed; do not assume it runs in Docker init.

---

## 6. Auth, roles, security invariants

### Login

1. User enters email → `request-code` (same generic response whether user exists).
2. 6-digit code hashed in memory (HMAC with `JWT_SECRET`); TTL 10 min; resend cooldown 60s; max 5 attempts.
3. No SMTP in development → code printed to backend console.
4. `verify-code` sets cookie `accessToken` (`httpOnly`, `sameSite=strict`, `secure` when request is HTTPS, path `/api` by default via `COOKIE_PATH`).
5. Logout increments `token_version` (revokes all sessions) and clears cookie.

### Roles

| Role | Capability summary |
|---|---|
| `admin` | Sees **all** projects; users admin; delete project/client; department boards (invoices/staff/load-map/hiring) |
| `manager` | **Same project visibility as employee** (`project_members` only). On assigned projects: edit project/team, see team docs, assign/edit others’ tasks; clients + plan/info edits; **not** users / deletes / department-wide staff boards |
| `employee` (default) | Only projects in `project_members`; log updates, stages, add/complete tasks; field-edit only own/created tasks |

Do not confuse `users.role=manager` with `project_members.member_role=manager` (project lead label / load). Visibility bypass is `seesAllProjects` (**admin only**), not `isPrivileged`. Full matrix: [`docs/role-matrix.md`](./role-matrix.md).

Frontend mirrors privileged routes; **server must remain authoritative** (`allowRoles`, membership checks in services).

### Security controls already in place

- JWT not readable by JS (cookie-only)
- CSRF: mutating `/api` requires `X-Requested-With: XMLHttpRequest`
- CORS: `FRONTEND_URL` or same Host as request
- Helmet on API; CSP / frame / nosniff etc. on nginx
- Rate limits: 1000/15m API; 20/15m login
- Parameterized SQL; sanitize-html / enum / email validation
- Security JSON logs (`"type":"security"`)
- Fail-fast if `JWT_SECRET` missing, &lt;32 chars, or example-like
- Production warns if SMTP incomplete

---

## 7. How to run locally (development)

From README + `.env.example` files (ports in BackEnd/FrontEnd examples may differ from README defaults):

```bash
# MySQL local
mysql -u root < dataBase/01-init.sql
# optional: mysql -u root < dataBase/02-seed.sql

cd BackEnd && cp .env.example .env   # set MYSQL_*, JWT_SECRET (≥32, not example), FRONTEND_URL, ADMIN_EMAIL
npm install && npm run dev           # PORT from .env (example 4321)

cd FrontEnd && cp .env.example .env  # VITE_API_URL=/api/, VITE_PORT, VITE_PROXY_TARGET → backend
npm install && npm run dev
```

- Backend scripts: `dev` (nodemon + ts-node), `build` (tsc), `start` (node dist).
- Frontend: `dev`/`start` (vite), `build`, `preview`.
- Axios: `withCredentials: true`; basename from Vite `BASE_URL` (supports path deploy).

**Do not** point a local experiment at the production MySQL volume without an explicit backup/restore plan.

---

## 8. How it runs on the server (production)

### Docker Compose (standard)

```bash
cp .env.example .env   # secrets, FRONTEND_URL, SMTP, ADMIN_EMAIL, APP_PORT
docker compose up -d --build
```

- Services: `pm-mysql`, `pm-backend`, `pm-frontend`
- MySQL init scripts from `./dataBase` run **only on first empty volume**
- Frontend publishes `${APP_PORT:-80}:80`
- Optional TLS overlay: `docker compose -f docker-compose.yml -f docker-compose.tls.yml up -d --build` with `./certs/{fullchain,privkey}.pem`

### Live shared-host path deploy (critical)

`FrontEnd/nginx/http.conf` is configured for **path prefix `/pm`** on an existing host:

- Comment in file: Caddy terminates HTTPS for **whosintomorrow.com** and forwards `/pm` to this nginx.
- App expected with Vite base `/pm/` and API base `/pm/api/`.
- Locations: `/pm/`, `/pm/api/`, special long-lived `/pm/api/live` (SSE, buffering off).
- Git history includes commit: *Support hosting the app under a /pm path on a shared server.*

**Invariant:** Production is co-hosted with SeeYouTomorrow under `/pm`. Changing nginx default, cookie path, Vite base, or API prefix without coordinated rebuild/redeploy **will break the live system**.

Timezone for containers: `Asia/Jerusalem`.

---

## 9. Important invariants (do not break casually)

1. **Live `/pm` path hosting** — cookie path, nginx locations, Vite `base`, `VITE_API_URL` must stay aligned.
2. **Non-admin project scoping** — manager and employee always filter via `project_members` on the server (`seesAllProjects` = admin only).
3. **Cookie-only JWT + CSRF header** — do not move token to localStorage; keep custom header on mutations.
4. **`token_version`** — logout/revoke semantics depend on it.
5. **MySQL volume** — `docker compose down -v` destroys data; init SQL re-runs only on fresh volume.
6. **OTP store is in-memory** — backend restart clears pending codes (users request again).
7. **SSE live channel** — nginx must not buffer `/api/live` (or `/pm/api/live`).
8. **Hebrew RTL + desktop layout** — preserve UX expectations of the learning team.
9. **No passwords** — auth is email OTP + SMTP (or console in dev).
10. **Secrets** — never commit `.env`; never weaken `JWT_SECRET` validation.

---

## 10. Obvious improvement areas (observations only — no changes)

- **Duplicate `* 2.*` files** in the working tree (macOS copy artifacts under BackEnd/FrontEnd) — clutter; risk of editing the wrong file; should be cleaned in a dedicated hygiene pass, not mixed with features.
- **Two nginx “modes”** — root `app-locations.conf` vs path `/pm` in `http.conf`; document which image/config is actually deployed on the live host before changing either.
- **In-memory OTP** — multi-instance backend would not share codes; fine for single container, fragile if scaled.
- **`02-seed.sql` / `03-user-logins.sql` ops story** — seed not in git; login SQL not in Compose init; onboarding of new environments needs a clear checklist.
- **Placeholder admin email** in `03-user-logins.sql` (`your_email@gmail.com`) — verify production users before relying on that script.
- **Rate limit 1000/15m** is relatively high; revisit if exposed more broadly.
- **Frontend/backend enum duplication** — keep in sync manually (`BackEnd/src/enum` vs `FrontEnd/.../models/enum`).
- **Dev port examples** (4321/5291) differ from README’s 4000/5173 — follow the `.env.example` next to each package to avoid proxy mismatches.
- **iCloud Desktop path** for the local checkout — sync quirks possible; prefer intentional git remotes over relying on cloud file sync for deploy artifacts.

---

## 11. Constraint for all future work

> The live system on the server must keep working. Prefer additive, backward-compatible changes; test path-prefix `/pm` behavior; never destroy MySQL volumes; never deploy from this agent unless explicitly ordered. This briefing is documentation only.

---

*Generated from read-only exploration of the local checkout and README/compose/nginx/source layout. Asia/Jerusalem machine context.*
