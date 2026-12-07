# Catecheo — current demo and test data

Inventory of demo/test data as defined in the **repository** (`supabase/seed.sql`, `scripts/seed-demo-staff.mjs`, `scripts/migrate.mjs`, isolation tests) plus a **Preview operational note** from a 2026-12-05 exit check. That Preview note is **not** encoded in seed files and may be incomplete or outdated; re-verify against the live Preview database when accuracy matters.

**Never store or commit real secrets.** Where a shared test password is used, this doc says only: shared test password, not stored here.

**Production / `catecheo-prod` is out of scope and must stay untouched.**

---

## What the repo seeds create

### `supabase/seed.sql` (local + CI only)

Header comment in the file: *“Local and CI only. Preview and Production do not run this file.”*

`scripts/migrate.mjs` applies this file **only** when `DATABASE_MIGRATION_URL` points at a local host (`zimablade`, `localhost`, `127.0.0.1`, or `::1`). Hosted Preview/Production migrations skip seeding.

| Parish name | Slug | Status | Default locale | Timezone | Plan |
| --- | --- | --- | --- | --- | --- |
| Demo Parish A | `demo-a` | `active` | `en` | `America/Chicago` | `placeholder` |
| Demo Parish B | `demo-b` | `active` | `es` | `America/Chicago` | `placeholder` |

Also inserts `tenant.parish_settings` for each, with `display_name` JSON `{ en: <tenant.name>, es: <tenant.name> }`.

**Not created by `seed.sql`:** users, memberships, groups, cycles, invitations, platform admins, people, or enrollments.

### `npm run db:seed-demo-staff` → `scripts/seed-demo-staff.mjs` (local tooling)

Requires local Supabase URL, service role key, and `DATABASE_MIGRATION_URL` (from `.env.local`). Creates or updates:

| Email | Role / grants | Parishes |
| --- | --- | --- |
| `demo-admin@catecheo.test` | Auth user + `public.profiles` (first/last: Demo / Admin, locale `en`) | `parish_admin` membership on **both** `demo-a` and `demo-b` |
| same user | `public.platform_admins` | platform console |

Password: generated into `LOCAL_DEMO_PASSWORD` in `.env.local` (or taken from that env var if already set). Treat as: **shared test password, not stored here**.

This script is **not** run by CI or by Preview deploy.

### Isolation / unit tests

`src/lib/isolation.test.ts` expects seeded `demo-a` / `demo-b` after migrate+seed, then creates **ephemeral** rows (profiles, groups, memberships, invitations, cycles) that exist only for the test run. Those rows are not product demo data.

Other unit tests use fictional addresses such as `*.catecheo.test` and hostnames like `demo-a.local.catecheo.com` in assertions only.

---

## Demo parish URLs by environment

| Slug | Local | Preview | Production |
| --- | --- | --- | --- |
| `demo-a` | `http://demo-a.local.catecheo.com:3000` | `https://demo-a.preview.catecheo.com` | Not a real-parish seed; do not assume Production has these tenants |
| `demo-b` | `http://demo-b.local.catecheo.com:3000` | `https://demo-b.preview.catecheo.com` | Same |

Related fixed hosts:

| Area | Local | Preview |
| --- | --- | --- |
| App | `http://app.local.catecheo.com:3000` | `https://app.preview.catecheo.com` |
| Admin | `http://admin.local.catecheo.com:3000` | `https://admin.preview.catecheo.com` |

DNS notes in planning history: Preview CNAMEs for `app`, `admin`, `demo-a`, and `demo-b` under `preview.catecheo.com` were configured for Vercel. That confirms **host aliases** for `demo-a` / `demo-b` on Preview; it does not by itself prove which rows exist in `catecheo-preview`.

---

## Groups and cycles in seed files

| Source | Groups | Cycles |
| --- | --- | --- |
| `supabase/seed.sql` | **None** | **None** |
| `scripts/seed-demo-staff.mjs` | **None** | **None** |

Any group or cycle on a demo parish was created through the UI, platform/parish flows, or ad hoc SQL—not by the committed seed.

Older planning text that describes “English and Spanish groups, staff in all three roles, and participants” for every environment is **aspirational** relative to today’s seed files.

---

## Local versus Preview

| Item | Local (after migrate + optional seed-demo-staff) | Preview (`catecheo-preview`) |
| --- | --- | --- |
| `demo-a` / `demo-b` tenants + empty parish_settings | Yes, from `seed.sql` via migrate | **Not** from this seed file. Tenants appear only if created earlier (console, manual SQL, or prior ops). |
| `demo-admin@catecheo.test` parish admin + platform admin | Only if `db:seed-demo-staff` was run | Not defined in repo seeds |
| Groups / cycles / multi-role staff | Created manually or via UI | Same—manual / exit-test data if present |
| Invitation mail | Mailpit | Resend |
| Auth / DB project | Local Supabase stack | Hosted `catecheo-preview` |

CI’s isolation job uses a throwaway Postgres service, runs migrate (which seeds `demo-a` / `demo-b` because the host is `127.0.0.1`), then runs isolation tests. That data is discarded with the runner.

---

## Known Preview data (2026-12-05 exit check — verify live)

The following was reported from a Preview exit check on **2026-12-05**. It is **not** present in `seed.sql` or `seed-demo-staff.mjs`. Treat as a checklist against Preview, not as guaranteed current state.

| Kind | Detail |
| --- | --- |
| Parish | **Demo Parish A**, slug **`demo-a`**, URL `https://demo-a.preview.catecheo.com` |
| Host alias | **`demo-b`** Preview host may exist (`https://demo-b.preview.catecheo.com`); parish row may or may not match local seed naming |
| Group | **Demo Group** / **Grupo Demo** (bilingual name; not in repo seed) |
| Parish admin | `ivanjr+catecheo-admin@gmail.com` |
| Coordinator | `ivanjr+catecheo-coordinator@gmail.com` |
| Catechist | `ivanjr+catecheo-catechist@gmail.com` |
| Platform admin | `ivan.jr@gmail.com` |
| Passwords | **shared test password, not stored here** |

Cycles, invitations, audit rows, and Demo Parish B memberships were not fully enumerated in that exit note.

---

## Scripts summary

| Script / command | Creates |
| --- | --- |
| `npm run db:migrate` (`scripts/migrate.mjs`) | Applies all `supabase/migrations/*.sql`; on **local** hosts also runs `supabase/seed.sql` (`demo-a`, `demo-b` + settings); on hosted may set `catecheo_app` password from CI secret (never commit that value) |
| `npm run db:seed-demo-staff` | Local Auth user `demo-admin@catecheo.test`, profile, memberships on both demos, platform admin |
| `supabase/config.toml` `[db.seed]` | Points Supabase CLI resets at `./seed.sql` (same parish seed) |

---

## Gaps relative to planned demo richness

Committed seeds today give **two empty demo parishes** (plus an optional single local admin user). They do **not** yet seed:

- Multiple groups per parish
- Coordinators / catechists
- Program cycles
- People or enrollments

Those remain next-work / manual Preview fixtures until seed files are extended on purpose.
