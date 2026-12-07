# Catecheo — application documentation (as of today)

This document describes what the `ivan-jr-gmail-com/catecheo` codebase ships on the `preview` branch, plus the product spec, phase status, and Preview operations that live outside the repo. The planning record (`InitialThoughts/`, including the decision log and build plan) is gitignored on purpose (D-069) and is not on GitHub.

**Production (`main` / `catecheo-prod`) must stay untouched.** Day-to-day work and Preview deploys use the `preview` branch and the `catecheo-preview` database only. Do not deploy Production, delete data, or reset a database password from routine docs or Preview work.

---

## Purpose

Catecheo is a multi-tenant web app for administering **OCIA** (Order of Christian Initiation of Adults) programs in Catholic parishes. The UI is bilingual (**English / Spanish**). Parish staff manage parish setup, staff invitations, groups, and program cycles; a platform administrator creates and suspends parishes.

People (participants) and enrollments are **not** on `preview`. A local uncommitted draft exists and is described under [People and enrollments draft](#people-and-enrollments-draft-uncommitted). It is not deployed.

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

## Spec and requirements

Catecheo is a multi-tenant SaaS for Catholic parishes running OCIA. It grows out of **ocia-management**, the live single-parish app for St. Bartholomew’s (St. Bart’s) at `ocia.sousacloud.com` and, until go-live, `st-bart.catecheo.com`. That app is a **benchmark only**: no shared code, data, infrastructure, or schedule (D-064). This repository is a new codebase (D-015).

The customer is the parish (D-001). A diocese layer can come later; the security boundary is always the parish. Only staff and volunteers log in (D-004). Participants never have accounts. Onboarding is invitation-only (D-003). Billing is out of the MVP; a parish is `active` or `suspended` (D-005).

Guiding rules:

- Parish staff are often not technical. Security stays in the database and the server, not in extra login steps (P-001).
- Build cheaply, but do not build disposable architecture (P-002). Start on Vercel Hobby and Supabase Free; move to paid plans before any real parish data (D-021, about $55/month).
- Every screen works on a phone, a tablet, and a computer (P-003, D-047). Tap targets are at least 44px. Tables become cards below 768px. Attendance on a phone is the critical future screen. There is no full offline mode; failed saves must stay visible and retry (D-048).

A feature is done only when it is bilingual, checked at phone/tablet/desktop, authorized through `withTenant` and `lib/authz`, covered by unit tests and (for new tenant tables) isolation tests, audited when it changes sensitive data, and tried on Preview.

## Phase plan and status

Phases are exit criteria, not fixed dates. Pace is best effort (D-065). The calendar in the build plan is only a guide: Phase 0 and the start of Phase 1 in Nov–Dec 2026; Phase 1 complete and Phase 2 in Jan–Mar 2027; registration and reports in the spring; hardening in the summer; St. Bart’s setup in August 2027.

| Phase | What it is | Status |
| --- | --- | --- |
| **0 · Setup** | Repo, Vercel, Supabase preview and prod, DNS, Resend domain, CI, empty app on `app.preview.catecheo.com` | **Done** (2026-11-11). Pipeline run `43112531861`. |
| **1 · Foundation** | Shell, hostname routing, RLS, login, invitations, platform console, parish settings, groups, cycles, staff | **Built.** Local exit passed on 2026-12-03. Preview is deployed. The Preview exit walkthrough is **not** done (see [Dec 5 Preview exit check](#dec-5-preview-exit-check)). |
| **2 · Core program** | People and enrollments, sacramental and pastoral records, sessions, attendance, rites, dashboard | **Next**, after the Preview exit. A local people/enrollments draft is uncommitted and is not this exit. |
| **3 · Registration** | Public form, Turnstile, immediate create, review/merge, public calendar, team page, QR | Not started. |
| **4 · Reports** | Attendance, rosters, contacts, exports, badges | Not started. Not required on go-live day. |
| **5 · Hardening** | Support grants in the UI, backups and a restore drill, monitoring, Playwright, paid plans | Not started. |
| **Go-live** | St. Bart’s 2027–28 cycle | See [Go-live target](#go-live-target). |

## Design decisions and why

The decision log wins where it refines the original architecture notes. The choices that explain the code:

| Decision | Why |
| --- | --- |
| Parish is the tenant (D-001, D-018) | Dioceses and billing can sit above a parish later. Isolation cannot be retrofitted. |
| Hostname picks the tenant (D-033) | The browser must not be able to send `x-tenant-*` or `x-parish-*` and see another parish. `proxy.ts` deletes those headers. |
| `catecheo_app` has no table privileges (D-034) | The runtime login can only `SET ROLE` to `app_tenant` or `app_public` inside `withTenant`. A missed wrapper fails closed. |
| Forced RLS, one policy shape (D-036) | Every tenant table uses `tenant_id = app.current_tenant_id()`. Fail closed. |
| Role and group rules live in `lib/authz` (D-013, D-037) | Tenant isolation is in Postgres. Who may invite, edit settings, or (in the draft) enroll is one module with tests. Group scope can move into RLS later. |
| Three parish roles (D-010, D-024, D-032) | Parish admin sees every group. Coordinator and catechist get an explicit group list, never “all” by default. Catechists will only write attendance. |
| Platform admin is not a parish role (D-012, D-028) | The console sees parish metadata and staff counts, never participant rows, unless a parish later grants time-limited support (D-041, not built). |
| Login cookie is shared per environment (D-023, D-062) | One sign-in opens `app.`, `admin.`, and parish hosts. Each environment has its own cookie name so local, Preview, and Production sessions cannot cross. |
| Invitations are hashed, one-time, 7 days (D-043) | The email link is the secret. The database stores only the hash. Accept runs on `app.` before the parish is known, on the privileged connection. |
| Mailpit locally, Resend when hosted (D-045) | If `MAILPIT_URL` is set, mail never leaves the home lab, even when a Resend key is also present. |
| Groups persist; a person is separate from a yearly enrollment (D-006, D-049) | Groups outlive a cycle. “Has this person done OCIA before?” is a search across enrollments, not a new person row each year. |
| One at-risk threshold per cycle (D-050) | St. Bart’s uses one number for the parish year (default 75), not a different cutoff per group. |
| Git deploys are off; CI migrates then deploys (D-061, D-071) | Code must not go live before the schema it needs. Production waits for Ivan’s approval on the GitHub `production` environment. |
| Work on `preview`, release by PR to `main` (D-063) | `main` is protected. Production is first exercised at the first real release. |
| Public repo; planning docs stay local (D-069) | Vercel Hobby can deploy a public repo. Secrets, real data, and `InitialThoughts/` stay off GitHub. |
| Tailwind and shadcn/ui (D-070) | Small component kit, 44px controls, cards on phones. The shadcn CLI could not be installed (`@babel/code-frame` was not published); the components were copied in. |
| US Central time (D-057) | New parishes default to `America/Chicago`. Timestamps are stored in UTC. The console formats times in Central. Hosting stays in us-east-1. |

D-019 named Drizzle. The app uses the `postgres` driver directly. Treat the code as the source of truth until the log is updated.

## Branding

Commit `754e698` on `preview` (2026-12-05) replaces the plain black-and-white shell with the catecheo.com look. It is visual only: tokens, type, logo, and chrome. Product behavior did not change in that commit.

The marketing site at `catecheo.com` stays a separate home-lab container (D-059). The app borrows its palette. The logo is loaded from `https://catecheo.com/assets/catecheo-logo.svg`.

| Token | Value | Use |
| --- | --- | --- |
| Navy | `#071a33` | Header, sidebar, buttons on ivory, body text on ivory |
| Navy 2 | `#0a2749` | Hover on navy chrome |
| Ivory | `#f8f4e9` | Workspace |
| Surface | `#fcfaf4` | Cards and fields |
| Gold | `#d4a73a` | Buttons on navy, focus ring |
| Gold 2 | `#efc968` | Hover on navy links |
| Logo gold | `#b48833` | Mark |
| Muted on dark | `#b9c4d2` | Secondary text on navy |
| Muted on light | `#5b6878` | Secondary text on ivory |
| Border | `#e5e3da` | Hairline on ivory |
| Success / danger | `#1f6b4a` / `#8f1d2c` | Status |
| Gold link on ivory | `#7f6423` | Only where a gold link must sit on ivory (contrast) |
| Page gradient | `#06172c` → `#071a33` → `#092440` | Body behind the navy chrome |

Rules that are easy to get wrong:

- On ivory, a button is navy with ivory text. On navy, a button is gold with **navy** text. Never ivory text on gold.
- Links on ivory are navy. Gold on ivory uses `#7f6423`, not `#d4a73a`.
- Radius is 8px. Pills are 999px.
- Headings are Cormorant Garamond 600 (italic 500). Body is Inter 400 and 600, via `next/font/google`.
- `--color-parish` feeds `--color-primary` on every element, so a parish can override the primary later without a restyle. `.theme-navy` sets primary to gold inside the header and sidebar only.
- Parish settings still do not edit `logo_path` or `primary_color`. Those columns are for a later per-parish brand, not this shell.

## Preview setup

Preview is the `preview` branch on Vercel project `catecheo` (team `catecheo`, Hobby) and Supabase project `catecheo-preview` in us-east-1. Data API is off. Migrations own RLS; Supabase automatic RLS stays off.

### Domains

Attached to the `preview` branch, HTTPS, DNS at Cloudflare (DNS only, not proxied):

- `https://app.preview.catecheo.com`
- `https://admin.preview.catecheo.com`
- `https://demo-a.preview.catecheo.com`
- `https://demo-b.preview.catecheo.com`

`*.local.catecheo.com` is an A record to `127.0.0.1`. A Cloudflare wildcard points other `*.catecheo.com` names at the Vercel project so a new parish hostname needs a Vercel domain API call, not a new DNS record. Explicit records such as `st-bart` still win. While ocia-management’s Vercel account claims `st-bart.catecheo.com`, each new Catecheo hostname also needs a `_vercel` TXT proof. The `st-bart` slug is reserved until go-live.

### Environment variable names

Values stay in the password manager, GitHub environments, or Vercel. They are not in this doc.

**Vercel, Preview only** (the app runtime):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `DATABASE_URL` — role `catecheo_app` through the pooler
- `DATABASE_PRIVILEGED_URL` — session pooler, `postgres.<project-ref>` user
- `RESEND_API_KEY`
- `MAILPIT_URL` must be **unset** so mail uses Resend

**GitHub environment `preview`** (CI only; the migration URL is never stored on Vercel):

- `DATABASE_MIGRATION_URL` — session pooler, owner user
- `CATECHEO_APP_PASSWORD` — applied to role `catecheo_app` by `scripts/migrate.mjs`
- `VERCEL_TOKEN`

**Repository variables:** `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`.

**Local `.env.local` names** (gitignored): the same app variables, plus `LOCAL_DEMO_PASSWORD` and `MAILPIT_URL`. `TURNSTILE_SECRET_KEY` and `VERCEL_API_TOKEN` are placeholders for later phases.

### Auth URLs

On `catecheo-preview`, the Auth site URL is `https://app.preview.catecheo.com`. Redirects are allowed for `app`, `admin`, `demo-a`, and `demo-b` on `.preview.catecheo.com`. Signup is off. Local `supabase/config.toml` points Auth at `http://app.local.catecheo.com:3000`; the running ZimaBlade stack has not been restarted since that change, so a local reset email has not been confirmed.

### Database pooler roles

Supavisor accepts a custom login. Migrations use the **session** pooler (port 5432) on `aws-0-us-east-1.pooler.supabase.com` as `postgres.<project-ref>`. The runtime role is `catecheo_app.<project-ref>`. The transaction pooler (port 6543) was verified for `catecheo_app`: transaction-local settings are visible inside the transaction and gone after commit. Direct Supabase connections are IPv6-only, so CI uses the pooler.

`catecheo_app` is `LOGIN NOINHERIT` with **no** `BYPASSRLS` and no table grants. It may `SET ROLE` to `app_tenant` or `app_public` (both `NOLOGIN`). The local owner role `postgres` is not a superuser but **does** have `BYPASSRLS`. Invite accept and a few audited platform writes use `DATABASE_PRIVILEGED_URL` for that reason. Do not grant `catecheo_app` bypass.

`node-postgres` treats `sslmode=require` in a URL as full certificate verification and fails on Supabase’s CA. `scripts/migrate.mjs` sets TLS itself. `psql` in CI is unaffected.

### Bypass status

**Vercel Authentication (Deployment Protection) is on** for Preview. Only a Vercel-logged-in visitor can open `*.preview.catecheo.com`. **Protection Bypass for Automation is not configured.** That is why an unattended browser cannot finish the Preview exit. Revisit the bypass before Phase 3 (a stranger must register on Preview) and before CI browser tests (D-073).

RLS bypass is separate and must stay limited to the owner connection, as above.

## Dec 5 Preview exit check

The Phase 1 exit on Preview was **not completed**.

What was already true going into that check (status from 2026-12-04, CI run `47450753683`):

- Checks, database isolation, and Deploy Preview passed. Deploy Production was skipped.
- Preview was serving the `preview` branch (`d7cfbdf`, then the branding commit `754e698` on 2026-12-05).
- `ivan.jr@gmail.com` is a confirmed Auth user on `catecheo-preview`, with a `profiles` row and a `platform_admins` row.
- Auth site URL and the four Preview redirects above were set.

The browser opened `https://admin.preview.catecheo.com` and stopped on the **Vercel login**. No parish was created, no invitation was sent, and no coordinator or catechist was accepted on Preview in that attempt. An earlier draft of [`demo-and-test-data.md`](./demo-and-test-data.md) listed a “Demo Group” and plus-address staff on Preview. Those rows are **not** in the session record. Do not assume they exist.

The same exit **did** pass locally on 2026-12-03. See [`demo-and-test-data.md`](./demo-and-test-data.md).

Next step is still that Preview walkthrough, once a person who is signed in to Vercel runs it, or once a protection bypass exists. Do not treat the uncommitted people draft as a substitute.

## People and enrollments draft (uncommitted)

On the developer machine, the `preview` working copy has a **local draft** of the Phase 2 roster. It is not committed, not on this docs branch, and not deployed. `agent/` and `login/` in that working copy are unrelated untracked folders and are not part of the draft.

Intended behavior (D-049), as far as the draft goes:

- A person belongs to the parish (`tenant.participants`): first name, last name, preferred name, email, phone, language (`en`/`es`), date of birth, source `manual` (later `registration` or `import`).
- Each cycle is one enrollment in one group (`tenant.enrollments`). Status is `active`, `inactive`, `withdrawn`, or `completed`. One enrollment per person per cycle.
- Both tables use the same forced RLS helper as the other tenant tables.
- `/participants` on the parish host searches by name across cycles (limit 200). Catechists see enrollments in their groups. Any active member may view. A parish admin or coordinator may add a person (with a first enrollment) or enroll an existing person in another cycle.
- Creates write `participant.created` and `enrollment.created` to `audit_events`.
- English and Spanish copy is in the local dictionary edits. Ivan has not reviewed that copy (D-066).
- The draft migration is `supabase/migrations/20261204190000_participants.sql`. It is untracked. Sacramental records, documents, sessions, and attendance are not in the draft.

The shell’s People link is part of the same uncommitted edit. The committed sidebar has Parish and Staff only.

## Go-live target

St. Bart’s **2027–28** cycle runs on Catecheo from the first registration (D-002, D-068).

- The **2026–27** cycle, including the Spanish group’s hybrid paper process, finishes on ocia-management.
- The next cycle starts in **September 2027**. There is no registration before then.
- Production must be ready (isolation, backups, registration open) by the **end of August 2027**. August is for creating the St. Bart’s parish, staff training, and the DNS cut: remove the explicit `st-bart` record so the wildcard reaches Catecheo, and attach `st-bart.catecheo.com` to this Vercel project. ocia-management can remain at `ocia.sousacloud.com`.
- History import of past cycles is record-keeping only, from an export, after the current cycle ends. It is not on the critical path. There is no live connection to ocia-management (D-016).
- Phase 4 reports are needed later in the cycle, not on day one.

## Known issues

- Preview exit is blocked by Vercel Authentication. Bypass for automation is not set.
- ZimaBlade Supabase CLI is still **2.122.1**. The PC pin is **3.5.0** (D-079). Replace the ZimaBlade binary before the next `supabase start`. The local stack has been left running so Auth settings in `config.toml` are not necessarily live.
- Hosted invitation mail does nothing useful until `RESEND_API_KEY` is set on Vercel and `MAILPIT_URL` is unset. Whether that key is present was not re-checked after the Dec 4 deploy. The local key is empty on purpose.
- The Vercel CLI is not installed on the dev PC, and there is no `.vercel` link. Deploys go through GitHub Actions.
- Spanish through the Phase 1 staff flow was approved on 2026-12-03. Later text, including the people draft, still needs Ivan’s review.
- GitHub 2FA on the personal account was deferred until before real parish data.
- Turnstile, MFA for platform admins, support-grant UI, and per-parish logo/color editing are not built.
- The people draft was started before the Preview exit finished. Leave it uncommitted until that exit is done, unless Ivan says otherwise.

## Known gaps / next work

Documented against the current schema and UI—not Phase plans:

- **People and enrollments** — not on `preview`. The uncommitted local draft is described above. Sacramental records, sessions, and attendance are still absent even from that draft.
- **Parish branding assets** — `logo_path` / `primary_color` columns exist; settings UI does not edit them (“logo comes later”).
- **Sessions, attendance, rites, sacramental/pastoral records** — not in migrations or app routes.
- **Turnstile / public registration** — env placeholder only; deferred.
- **Coordinator/catechist product workflows** — they can authenticate and land on the parish; management UIs are parish-admin only.
- **Aspirational seed** in older planning docs (multiple groups, all roles, sample participants on every environment) does **not** match `supabase/seed.sql` today. See [`demo-and-test-data.md`](./demo-and-test-data.md).
