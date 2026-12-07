# Catecheo — application documentation (as of today)

This document describes what the `ivan-jr-gmail-com/catecheo` codebase ships **today** on the `preview` branch. It is based on the app source, `supabase/migrations`, `supabase/seed.sql`, scripts, and `.github/workflows/ci.yml`. Planning docs may describe later phases; those are called out only as gaps.

**Production (`main` / `catecheo-prod`) must stay untouched.** Day-to-day work and Preview deploys use the `preview` branch and the `catecheo-preview` database only.

---

## Purpose

Catecheo is a multi-tenant web app for administering **OCIA** (Order of Christian Initiation of Adults) programs in Catholic parishes. The UI is bilingual (**English / Spanish**). Parish staff manage parish setup, staff invitations, groups, and program cycles; a platform administrator creates and suspends parishes.

People (participants) and enrollments are **not** implemented yet (see [Known gaps](#known-gaps--next-work)).

---

## Architecture

| Layer | What ships today |
| --- | --- |
| App | **Next.js 16** (App Router) + **React 19**, TypeScript, Tailwind CSS 4, shadcn/ui-style primitives under `src/components/ui/` |
| Auth | **Supabase Auth** (`@supabase/ssr` / `@supabase/supabase-js`). Browser table access is not used for parish data. |
| Database | **Postgres** (Supabase). Runtime role `catecheo_app` with `SET ROLE` into `app_tenant` / `app_public`; table access gated by **forced RLS**. |
| Hosting | **Vercel**. Git auto-deploy is disabled (`vercel.json`); GitHub Actions deploys via the Vercel CLI. |
| Email | **Mailpit** locally; **Resend** on Preview/Production for invitation mail. |
| Multi-tenancy | One Postgres database per environment; tenants are rows in `public.tenants`. Hostname slug selects the parish (no client-supplied tenant headers). |

### Host areas

`src/lib/host.ts` classifies the request `Host` header:

| Area | Example hosts | Role |
| --- | --- | --- |
| **app** | `app.local.catecheo.com`, `app.preview.catecheo.com`, `app.catecheo.com`; also bare `localhost` locally | Sign-in, parish picker, invitation accept |
| **admin** | `admin.*.catecheo.com` | Platform console (platform admins only) |
| **parish** | `{slug}.*.catecheo.com` | That parish’s home and parish-admin screens |
| **marketing** | `catecheo.com`, `www.catecheo.com` | Marketing copy |
| **reserved** | slugs such as `api`, `docs`, `mail`, `status`, `st-bart`, `local`, `preview`, `send` | Never a parish; 404 |

`src/proxy.ts` strips injected tenant headers (`x-catecheo-*`, `x-tenant-*`, `x-parish-*`), refreshes the Supabase session cookie, and redirects bare loopback to `app.local.catecheo.com`.

---

## Environments

| | Local | Preview | Production |
| --- | --- | --- | --- |
| Purpose | Day-to-day development | Shared test on real infra | Real parish data |
| Code branch | local checkouts | **`preview`** | **`main`** |
| App | `npm run dev` on the developer machine | Vercel Preview deploy | Vercel Production deploy |
| Database / Auth | Supabase stack (e.g. ZimaBlade: API `:54321`, Postgres `:54322`) | Supabase project **`catecheo-preview`** | Supabase project **`catecheo-prod`** |
| Hostnames | `*.local.catecheo.com:3000` | `*.preview.catecheo.com` | `*.catecheo.com` |
| Auth cookie | `sb-catecheo-local-auth-token` on `.local.catecheo.com` | `sb-catecheo-preview-auth-token` on `.preview.catecheo.com` | `sb-catecheo-production-auth-token` on `.catecheo.com` |
| Seed SQL | Applied by `npm run db:migrate` on local hosts | **Not** applied by migrate (hosted path) | **Not** applied by migrate |
| Deploy | — | Push to `preview` → CI → `deploy-preview` | Push to `main` → CI → `deploy-production` (GitHub **production** environment approval) |

**Do not change Production / `catecheo-prod`, deploy to Production, delete Production data, or reset Production DB passwords from routine Preview work.**

Environment variables are documented in `.env.example`. Real `.env*` files are gitignored and must never be committed.

---

## Roles and permissions

### Platform

- **`platform_admin`** — row in `public.platform_admins`. Checked via `app.am_platform_admin()` after a verified session. Can create parishes, invite the first parish admin, suspend/reactivate parishes, and view platform audit events. Platform console lives only on the **admin** host.

### Parish membership (`tenant.memberships.role`)

| Role | App permissions today (`src/lib/authz.ts`) |
| --- | --- |
| **parish_admin** | `invite_staff`, `manage_parish` (settings, groups, cycles, staff). Group scope is **`ALL`**. |
| **coordinator** | Sign in to the parish; no parish-admin management actions. Group scope is their assigned groups. |
| **catechist** | Same as coordinator for today’s screens. Group scope is their assigned groups. |

Support grants (`public.support_grants`) exist in the schema; the app treats `support` as non-managing (`can()` returns false when `ctx.support` is set). Suspended parishes block management actions and show a suspended message.

---

## Features and screens that exist today

### Shared shell

- Header with Catecheo logo, language switcher (EN/ES cookie), sign-in / sign-out.
- Parish sidebar links to **Parish** (`/settings`) and **Staff** (`/staff`) for parish admins only.
- Dictionaries: `src/i18n/dictionaries/en.json`, `es.json`.

### Central app host (`app.`)

| Route | Behavior |
| --- | --- |
| `/` | Requires sign-in; redirects to the parish host or `/parishes` |
| `/login` | Email/password sign-in |
| `/login/forgot` | Password reset request |
| `/login/update-password` | Set a new password from a reset link |
| `/parishes` | List of parishes the user belongs to (picker) |
| `/invite?token=…` | Accept a staff invitation (new account or existing session) |

### Platform console (`admin.`)

- Create parish: name, slug, timezone (default `America/Chicago`), default locale EN/ES, first admin email → creates tenant + settings + invitation and emails the link.
- List parishes with status and staff counts; invite first admin when none; suspend / reactivate.
- Recent platform audit events (America/Chicago display).

### Parish host (`{slug}.`)

| Route | Who | What |
| --- | --- | --- |
| `/` | Members | Parish name, signed-in email, role; links to settings/staff for admins |
| `/settings` | Parish admin | Bilingual display names, contact email/phone, address, website. Copy notes a **logo comes later** (columns `logo_path` / `primary_color` exist; UI does not edit them). |
| `/groups` | Parish admin | Create groups (EN/ES name fields, language), archive, suggest staff access for new groups |
| `/cycles` | Parish admin | Create program years (name, dates, at-risk threshold), set current, archive. At most one current cycle per parish (DB unique index). |
| `/staff` | Parish admin | Invite by email + role + groups; list/revoke open invitations; list staff and edit group assignments |

Marketing and unknown/reserved hosts show the appropriate message or 404.

---

## Data model

### Schemas

- **`public`** — cross-tenant registry and platform tables.
- **`tenant`** — parish-scoped tables; every row carries `tenant_id`.
- **`app`** — session helpers (`current_tenant_id`, `current_user_id`, `current_role`) and security-definer lookups.

### Main tables and relationships

```text
public.dioceses
public.tenants (slug, name, status, diocese_id?, default_locale, timezone, plan)
public.profiles (id → auth.users when present, email, names, locale)
public.platform_admins (user_id → profiles)
public.support_grants (tenant_id, granted_by, expires_at, …)
public.audit_events (append-only insert under tenant session)

tenant.parish_settings 1—1 tenants
tenant.memberships (user_id, role, status, team_* fields) → profiles
tenant.groups (bilingual name jsonb, language en|es, archived_at)
tenant.group_assignments (membership ↔ group)
tenant.invitations (email, role, group_ids[], token_hash unique, expires/accepted/revoked)
tenant.cycles (name, year, dates, is_current, at_risk_threshold_percent, archived_at)
```

There are **no** `people` / `participants` / `enrollments` tables in migrations yet.

### RLS approach

- `app.enforce_tenant_rls()` enables **FORCE ROW LEVEL SECURITY** and a policy: `tenant_id = app.current_tenant_id()`.
- Runtime app connects as `catecheo_app`, then `withTenant` sets `app.tenant_id` / `app.user_id` / `app.role` and switches to `app_tenant`.
- Browser `anon` / `authenticated` roles are revoked from application tables; parish data is read/written only from the server with the session wrappers.
- Narrow security-definer functions for login and invites: `lookup_parish`, `my_profile`, `my_parishes`, `my_membership`, `membership_status_for_email`, `am_platform_admin`, `parish_staff`.
- Audit events: insert-only for `app_tenant` when `tenant_id` matches the session; no select/update/delete for that role.

Migrations live under `supabase/migrations/` and are applied by `scripts/migrate.mjs` (`npm run db:migrate`).

---

## Auth and invitation flow

1. User signs in on the **app** host with Supabase email/password. Cookie name is environment-specific (see above).
2. After login, `listMyParishes` / `destinationAfterLogin` sends them to their only parish host, or to `/parishes` if they have several (or none).
3. **Invitations**
   - Platform creates a parish admin invite, or a parish admin invites staff from `/staff`.
   - Opaque token is emailed; only the **SHA-256 hash** is stored (`token_hash`).
   - TTL is **7 days**; single use (`accepted_at` / `revoked_at`).
   - Accept page runs on the **app** host. Token lookup uses the **privileged** DB connection before a parish session exists.
   - New users set a password and create a profile + membership; existing users with a matching email accept into the parish.
   - Coordinators/catechists store `group_ids` on the invitation; parish admins store none (all groups).

Password reset uses Supabase Auth reset email (configured against the Auth project / Mailpit locally per `.env.example` comments).

---

## Email sending

`src/lib/send-email.ts` chooses transport in this order:

1. **`MAILPIT_URL` set** → Mailpit HTTP API (local; never Resend).
2. Else **`RESEND_API_KEY`** → Resend API (`Catecheo <no-reply@catecheo.com>`).
3. Else **`INVITE_SMTP_HOST`** → plain SMTP.
4. Else → error (“Invitation mail is not configured”).

Invitation bodies are bilingual EN/ES plain text.

---

## CI/CD and deployment

Workflow: `.github/workflows/ci.yml`.

On **push** to `preview` or `main`, and on **PRs targeting `main`**:

1. **Checks** — gitleaks secret scan, `npm ci`, lint, typecheck, build (Node 24).
2. **Database isolation** — Postgres 17 service, `node scripts/migrate.mjs`, `npm run test:isolation`.

Then:

- Push to **`preview`** → migrate against Preview secrets → `vercel deploy` (Preview). Environment URL: `https://app.preview.catecheo.com`.
- Push to **`main`** → migrate against Production secrets → `vercel deploy --prod`, gated by the GitHub **production** environment (required reviewer).

Unit tests (locale, host, auth redirect, invitation, platform, parish, send-email) run via `npm test` locally; isolation tests are the CI job above.

---

## How to run locally

Requires **Node 24**. Point `.env.local` at the local Supabase stack (see `.env.example`; typically ZimaBlade hosts).

```bash
npm install
npm run db:migrate          # migrations + local seed (demo-a / demo-b)
# optional: npm run db:seed-demo-staff   # local demo admin user (see demo-and-test-data.md)
npm run dev                 # http://localhost:3000 → redirects to app.local.catecheo.com
```

Useful hosts (DNS `*.local.catecheo.com` → `127.0.0.1`):

- `http://app.local.catecheo.com:3000`
- `http://admin.local.catecheo.com:3000`
- `http://demo-a.local.catecheo.com:3000` / `http://demo-b.local.catecheo.com:3000`

Other scripts: `npm run lint`, `npm run typecheck`, `npm run build`, `npm test`, `npm run test:isolation` (needs a migrated local DB).

---

## Known gaps / next work

Documented against the current schema and UI—not Phase plans:

- **People and enrollments** — no tables, screens, or APIs for participants, person search across cycles, or enrollment in a cycle/group.
- **Parish branding assets** — `logo_path` / `primary_color` columns exist; settings UI does not edit them (“logo comes later”).
- **Sessions, attendance, rites, sacramental/pastoral records** — not in migrations or app routes.
- **Turnstile / public registration** — env placeholder only; deferred.
- **Coordinator/catechist product workflows** — they can authenticate and land on the parish; management UIs are parish-admin only.
- **Aspirational seed** in older planning docs (multiple groups, all roles, sample participants on every environment) does **not** match `supabase/seed.sql` today. See [`demo-and-test-data.md`](./demo-and-test-data.md).
