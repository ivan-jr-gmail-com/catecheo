# Phase One

Phase One is the foundation of Catecheo: a parish can be created, its first admin can sign in, and that admin can set up the parish, its groups, its cycle, and its staff. It is **done**. The local exit passed on 2026-12-03. The Preview exit passed on 2026-12-05. Production and `catecheo-prod` were not touched.

People and enrollments are **not** part of Phase One. That work is parked as an uncommitted local draft. See [What is parked](#what-is-parked).

Accounts and parishes from this phase are listed in [accounts.md](./accounts.md). The app as it ships is in [application.md](./application.md).

## Scope and goals

Phase One is the part of the build that cannot be retrofitted later: tenant isolation, login, bilingual UI, and the screens a parish admin uses before a cycle has participants.

Exit criterion, from the build plan: on Preview, create a parish from `admin.`, invite its admin, and have that admin invite a coordinator and a catechist with a group. Each person signs in and lands in the right place. Isolation tests stay green.

A feature in this phase is done when it is bilingual (English and Spanish), usable on a phone, authorized through `withTenant` and `lib/authz`, covered by tests, and tried on Preview. Spanish through the staff flow was approved on 2026-12-03. Later text still needs that review.

Go-live is still St. Bart’s **2027–28** cycle, with production ready by the **end of August 2027**. Phase One does not include registration, attendance, or reports.

## What was delivered

| Piece | What it does |
| --- | --- |
| App shell | English and Spanish, 44px controls, cards below 768px and a table from there up. Language follows the `catecheo_locale` cookie, then `Accept-Language`, then English. |
| Hostname routing | `app` (sign-in and invites), `admin` (platform console), `{slug}` (one parish), `www` (short marketing page). Reserved slugs, including `st-bart`, are never a parish. Client tenant headers are stripped. |
| Database foundation | Roles, forced RLS, audit log, parishes, profiles, memberships, groups, assignments, invitations, cycles. |
| Login | Email and password on `app.`. One shared cookie per environment. One parish goes straight there; more than one shows a picker. A wrong password is one message. Password reset pages exist. |
| Platform console | Create a parish, invite its first parish admin, suspend or reactivate it. The list shows staff counts and a pending admin email, never participant records. Creates and status changes are audited. |
| Invitations | Email plus role. A coordinator or catechist gets an explicit group list (checkboxes and Select all). A parish-admin invite stores none. The link is a hashed one-time token, 7 days. Accepting happens on `app.` and creates the profile and membership. English and Spanish email. |
| Parish settings | English and Spanish names, contact email, phone, address, website. |
| Groups | Both names and a language. People who already serve in every group are suggested for a new one. Archiving hides a group from new invitations. |
| Cycles | Name, dates, one at-risk threshold (default 75). The first cycle is current. Only one current cycle is allowed. |
| Staff | List each person with a role and group tags. A parish admin can change a coordinator or catechist’s role and groups. |

## Architecture and stack

- **Next.js 16** App Router, **React 19**, TypeScript, **Node 24**.
- **Tailwind CSS 4** and shadcn/ui components copied into `src/components/ui`. The shadcn CLI could not be installed because `@babel/code-frame` was not published.
- **Supabase Auth** for sessions. Parish data is not read from the browser. The cookie is `sb-catecheo-<environment>-auth-token`.
- **Postgres** through the `postgres` driver. The runtime login is `catecheo_app` (`LOGIN NOINHERIT`, no table grants, no `BYPASSRLS`). `withTenant` sets the transaction-local tenant, user, and role, then `SET ROLE` to `app_tenant` or `app_public`. Forced RLS requires `tenant_id = app.current_tenant_id()`.
- Invite accept and a few audited platform writes use the privileged owner connection, because they run before a parish session exists.
- **Vercel** hosts the app. Git auto-deploy is off. GitHub Actions migrates, then deploys.
- **Mailpit** locally. **Resend** on Preview, from `Catecheo <no-reply@catecheo.com>`. If `MAILPIT_URL` is set, mail stays on Mailpit even when a Resend key is also present.

The decision log named Drizzle. The running app uses the `postgres` driver. Treat the code as the source of truth.

## Supabase and Vercel Preview

Preview is the `preview` branch, Vercel project `catecheo`, Supabase project `catecheo-preview` (us-east-1). Values of secrets are not written here.

### Domains

These Preview hostnames are attached and aliased to the `preview` deployment:

- `https://app.preview.catecheo.com`
- `https://admin.preview.catecheo.com`
- `https://demo-a.preview.catecheo.com`
- `https://demo-b.preview.catecheo.com`

`*.local.catecheo.com` points at `127.0.0.1` for the home lab.

### Environment variable names

**Vercel Preview (app runtime):**

| Name | Which connection |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser auth only |
| `SUPABASE_SERVICE_ROLE_KEY` | Auth admin, server only |
| `DATABASE_URL` | `catecheo_app` on the **transaction** pooler (port 6543) |
| `DATABASE_PRIVILEGED_URL` | Owner user on the **session** pooler (port 5432) |
| `RESEND_API_KEY` | Invitation mail |
| `MAILPIT_URL` | Must be unset on Preview |

**GitHub environment `preview` (CI only):** `DATABASE_MIGRATION_URL` (session pooler, owner; never stored on Vercel), `CATECHEO_APP_PASSWORD` (applied to role `catecheo_app` by migrate), `VERCEL_TOKEN`.

**Repository variables:** `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`.

### Auth URLs

On `catecheo-preview`, the Auth site URL is `https://app.preview.catecheo.com`. Redirects are allowed for `app`, `admin`, `demo-a`, and `demo-b` on `.preview.catecheo.com`. Signup is off.

### Pooler roles

The pooler host is `aws-0-us-east-1.pooler.supabase.com`. Direct Supabase connections are IPv6-only, so CI uses the pooler.

- `DATABASE_URL` is `catecheo_app.<project-ref>` on the **transaction** pooler, port **6543**.
- `DATABASE_PRIVILEGED_URL` is `postgres.<project-ref>` on the **session** pooler, port **5432**.
- Migrations use that same session pooler via `DATABASE_MIGRATION_URL`.

`catecheo_app` cannot bypass RLS. The local owner role can. Do not grant the runtime role bypass.

`node-postgres` treats `sslmode=require` in a URL as full certificate verification and fails on Supabase’s CA. `scripts/migrate.mjs` sets TLS itself.

### Protection bypass

Vercel Authentication (Deployment Protection) is on. The **Vercel Preview protection bypass is still enabled.** Production was not deployed.

## CI

The typecheck fix is commit `d7cfbdf` on `preview` (“Fix send-email env typing so typecheck passes”).

GitHub Actions run `47450753683` is green: Checks, Database isolation, and Deploy Preview. Deploy Production was skipped.

Checks are gitleaks, lint, typecheck, and build on Node 24. Isolation runs migrations and `npm run test:isolation` on a throwaway Postgres 17. A push to `preview` migrates `catecheo-preview`, then `vercel deploy`. A push to `main` waits for the GitHub `production` environment reviewer and was not used in Phase One.

## Branding pass

Commit `754e698` on `origin/preview` (2026-12-05) applies the catecheo.com look to the app shell. It is visual only: tokens, type, logo, and chrome. Product behavior did not change.

Preview for that commit is aliased to:

- `admin.preview.catecheo.com`
- `app.preview.catecheo.com`
- `demo-a.preview.catecheo.com`
- `demo-b.preview.catecheo.com`

Navy header and sidebar, ivory workspace, gold focus ring. On ivory, buttons are navy with ivory text. On navy, buttons are gold with navy text. Never ivory text on gold. Links on ivory are navy. Headings are Cormorant Garamond. Body is Inter. The logo is `https://catecheo.com/assets/catecheo-logo.svg`. `--color-parish` feeds `--color-primary`, so a parish can override the primary later. `.theme-navy` uses gold as primary inside the header and sidebar only.

Parish settings still do not edit a parish logo or `primary_color`.

## Preview exit check (2026-12-05)

**Completed.** Preview was redeployed after the pooler fix. Production and `catecheo-prod` were not touched.

1. From `https://admin.preview.catecheo.com`, **Demo Parish A** was created: slug `demo-a`, time zone `America/Chicago`, language English.
2. The invitation email arrived from `Catecheo <no-reply@catecheo.com>`.
3. `ivanjr+catecheo-admin@gmail.com` (display name **Demo Admin**) accepted and landed on `https://demo-a.preview.catecheo.com` as **parish admin**.
4. Group **Demo Group / Grupo Demo** was created.
5. Coordinator `ivanjr+catecheo-coordinator@gmail.com` and catechist `ivanjr+catecheo-catechist@gmail.com` were invited, accepted, and assigned to Demo Group on `/staff`.
6. No open invitations remained.

The local exit on 2026-12-03 used a separate parish, Exit Parish (`exit-parish`), on the ZimaBlade. That is not the Preview data. See [accounts.md](./accounts.md).

### Known issue from the exit

Demo Group does not show on the coordinator or catechist home pages, even though it is assigned and `/staff` shows the assignment.

## Known issues

- Demo Group is missing on the coordinator and catechist home pages (above).
- The Vercel Preview protection bypass is still enabled. Deployment Protection is also still on.
- The ZimaBlade Supabase CLI is still 2.122.1. The PC pin is 3.5.0. Replace the ZimaBlade binary before the next `supabase start`. Local Auth settings in `config.toml` are not necessarily live until that restart.
- GitHub 2FA on the personal account was deferred until before real parish data.
- Turnstile, enforced MFA for platform admins, support-grant UI, and per-parish logo editing are not built.
- `docs/demo-and-test-data.md` on this branch still describes an earlier, unfinished reading of the Dec 5 check. [accounts.md](./accounts.md) and this file are the record of what completed.

## What is parked

People and enrollments are an **uncommitted local draft** on the developer’s `preview` working copy. They are not on `origin/preview`, not on this docs branch, and not deployed.

The draft adds `tenant.participants` and `tenant.enrollments` (one person per parish, one enrollment per person per cycle, one group on that enrollment), a `/participants` search, and audit events `participant.created` and `enrollment.created`. Sacramental records, sessions, and attendance are not in the draft. `agent/` and `login/` in that working copy are unrelated untracked folders.

## What comes next

Phase Two: the roster for real. A person record plus a yearly enrollment, search across cycles, then sacramental and pastoral records, sessions, attendance on a phone, rites, and a dashboard. The parked draft is a start on the first slice only. Fix the Demo Group home-page gap before or with that work. Phase Three (public registration) is after a coordinator can run a cycle on Preview.

## Older Cursor history

This was reviewed. No separate older Cursor history was found. Grok Build is the Cursor-derived app itself. Its only conversations for this project are this documentation thread and three others, about next steps and folder access. The Phase One record above comes from the git history, the local decision log (not in the repo), and the completed Dec 5 Preview exit.
