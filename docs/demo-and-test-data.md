# Catecheo — current demo and test data

Inventory of demo and test data from the repository **and** from local sessions that never became seed files. Preview rows that were not actually created are called out so they are not assumed.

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

## Local data created in the UI (ZimaBlade)

These rows are on the home-lab database. They are **not** in `seed.sql`. They were left in place after the local Phase 1 exit (2026-12-03). For every account below: **shared test password, not stored here**. `demo-admin@catecheo.test` is the one created by `db:seed-demo-staff` (`LOCAL_DEMO_PASSWORD` in `.env.local` only).

### Demo Parish A (`demo-a`) and Demo Parish B (`demo-b`)

From the seed, plus:

| What | Detail |
| --- | --- |
| User | `demo-admin@catecheo.test` — profile Demo Admin, locale `en`. Parish admin of **both** parishes. Also a platform admin. Only if `db:seed-demo-staff` has been run. |
| Demo Parish A settings | Contact phone `312-555-0100` saved in the browser. |
| Group on Demo Parish A | **English adults** / **Adultos en inglés**, active. |
| Cycle on Demo Parish A | **OCIA 2027–2028**, 1 Sep 2027–31 May 2028, at-risk threshold **75**, current cycle. |
| Demo Parish B | Seeded parish only. No group or cycle was recorded there. |

### Console Check

Created from the local platform console and left **active**.

| What | Detail |
| --- | --- |
| Parish | **Console Check**, slug `console-check`, still **active**. It was suspended and reactivated once during the console check, then left active. |
| Invitation | Open invite to `console-check@catecheo.test`. The demo admin has **no** membership, so opening the parish shows “no access”. |

### Exit Parish (`exit-parish`)

Created for the local Phase 1 exit and left as it was. Demo Parish A, Demo Parish B, and Console Check were not modified by this pass.

| Email | Name entered | Role | Groups |
| --- | --- | --- | --- |
| `exit-admin@catecheo.test` | Elena Cruz | Parish admin | All groups (no assignment rows) |
| `exit-coord@catecheo.test` | Mateo Alvarez | Coordinator | English adults / Adultos en inglés |
| `exit-catechist@catecheo.test` | Lucia Reyes | Catechist | English adults / Adultos en inglés |

The group **English adults** / **Adultos en inglés** was created on Exit Parish by the parish admin. Neither the coordinator nor the catechist sees Parish or Staff. The catechist cannot open Staff. Neither can open Demo Parish A.

No people or enrollments were created. The uncommitted roster draft has not been applied to this database as part of a recorded session.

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
| Groups / cycles / multi-role staff | On the ZimaBlade, from the UI (see above). Not in seed files. | Not created by the Dec 5 check. |
| Invitation mail | Mailpit | Resend |
| Auth / DB project | Local Supabase stack | Hosted `catecheo-preview` |

CI’s isolation job uses a throwaway Postgres service, runs migrate (which seeds `demo-a` / `demo-b` because the host is `127.0.0.1`), then runs isolation tests. That data is discarded with the runner.

---

## Preview (`catecheo-preview`) — what was actually recorded

`seed.sql` does **not** run on Preview. Hostnames `demo-a` and `demo-b` exist in DNS. That does not create tenant rows.

| What | Detail |
| --- | --- |
| Platform admin | `ivan.jr@gmail.com` — confirmed Auth user, `profiles` row, `platform_admins` row (status 2026-12-04). No parish membership was recorded. |
| Password | **shared test password, not stored here** |
| Parishes, groups, cycles, staff | **Not created by the Dec 5 exit check.** The browser stopped at the Vercel login on `https://admin.preview.catecheo.com`. |
| Earlier draft of this file | Listed “Demo Group / Grupo Demo” and `ivanjr+catecheo-admin@gmail.com`, `ivanjr+catecheo-coordinator@gmail.com`, and `ivanjr+catecheo-catechist@gmail.com`. Those addresses are **not** in the session record. Do not treat them as present. |

Production (`catecheo-prod`) was not seeded and was not touched.

## Dec 5 Preview exit check

The check did not finish. See [application.md](./application.md#dec-5-preview-exit-check). CI run `47450753683` had already deployed Preview. Branding commit `754e698` was pushed to `preview` the same day and redeployed the shell. Neither step created demo staff on `catecheo-preview`.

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
