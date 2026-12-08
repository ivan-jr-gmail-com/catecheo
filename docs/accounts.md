# Accounts, parishes, and senders

Every account and parish recorded so far, with its environment. Passwords are not stored in this doc. Where a person signs in with the shared test password: **shared test password, not stored here**.

Production (`catecheo-prod`) has no demo accounts and was not used for any of these rows.

Details of the Dec 5 Preview exit are in [phase-one.md](./phase-one.md). Local UI rows that are not in `supabase/seed.sql` are also summarized in [demo-and-test-data.md](./demo-and-test-data.md).

## Platform admin accounts

| Email | Display name | Environment | Notes |
| --- | --- | --- | --- |
| `ivan.jr@gmail.com` | not recorded | Preview (`catecheo-preview`) | Confirmed Auth user. Rows in `profiles` and `platform_admins`. No parish membership was recorded. Shared test password, not stored here. |
| `demo-admin@catecheo.test` | Demo Admin | Local (ZimaBlade) | Also parish admin of `demo-a` and `demo-b`. Created by `npm run db:seed-demo-staff`. Shared test password, not stored here (`LOCAL_DEMO_PASSWORD` in `.env.local` only). |

A platform admin is not a parish role. The console is on the `admin` host.

## Preview demo accounts

Created on 2026-12-05 on **Demo Parish A** (`demo-a`). No open invitations remained after the exit.

| Email | Display name | Role | Parish | Groups |
| --- | --- | --- | --- | --- |
| `ivanjr+catecheo-admin@gmail.com` | Demo Admin | Parish admin | Demo Parish A (`demo-a`) | All groups (parish admin) |
| `ivanjr+catecheo-coordinator@gmail.com` | not recorded | Coordinator | Demo Parish A (`demo-a`) | Demo Group / Grupo Demo |
| `ivanjr+catecheo-catechist@gmail.com` | not recorded | Catechist | Demo Parish A (`demo-a`) | Demo Group / Grupo Demo |

Shared test password, not stored here.

Known issue: Demo Group does not show on the coordinator or catechist home pages, even though `/staff` shows the assignment.

## Local test accounts

| Email | Display name | Role | Parish | Groups | Environment |
| --- | --- | --- | --- | --- | --- |
| `demo-admin@catecheo.test` | Demo Admin | Parish admin and platform admin | `demo-a` and `demo-b` | All groups in each | Local |
| `exit-admin@catecheo.test` | Elena Cruz | Parish admin | Exit Parish (`exit-parish`) | All groups | Local |
| `exit-coord@catecheo.test` | Mateo Alvarez | Coordinator | Exit Parish (`exit-parish`) | English adults / Adultos en inglés | Local |
| `exit-catechist@catecheo.test` | Lucia Reyes | Catechist | Exit Parish (`exit-parish`) | English adults / Adultos en inglés | Local |

Shared test password, not stored here.

`console-check@catecheo.test` is an **open invitation** on Console Check, not an accepted account. The demo admin has no membership there.

Isolation tests create extra profiles, groups, and invitations on a throwaway database and discard them. Those addresses are not accounts to sign in with.

## Parishes

| Name | Slug | Subdomain | Time zone | Language | Environment | Status |
| --- | --- | --- | --- | --- | --- | --- |
| Demo Parish A | `demo-a` | `demo-a.preview.catecheo.com` | `America/Chicago` | English | Preview | Active. Created 2026-12-05 from the platform console. |
| Demo Parish A | `demo-a` | `demo-a.local.catecheo.com` | `America/Chicago` | English (`default_locale` `en`) | Local | Active. From `supabase/seed.sql`. Phone `312-555-0100` saved in settings. |
| Demo Parish B | `demo-b` | `demo-b.local.catecheo.com` | `America/Chicago` | Spanish (`default_locale` `es`) | Local | Active. From `supabase/seed.sql`. No group or cycle was recorded. |
| Demo Parish B | `demo-b` | `demo-b.preview.catecheo.com` | — | — | Preview DNS only | The hostname is attached. `seed.sql` does not run on Preview, and the Dec 5 exit did not create this tenant. Do not assume a Preview row. |
| Exit Parish | `exit-parish` | `exit-parish.local.catecheo.com` | `America/Chicago` (console default) | Not recorded beyond the group names | Local | Active. Local Phase 1 exit, 2026-12-03. |
| Console Check | `console-check` | `console-check.local.catecheo.com` | `America/Chicago` (console default) | Not recorded | Local | Active. Suspended once and reactivated during the console check, then left active. |

`st-bart` is a reserved slug, not a parish, until go-live.

## Groups and cycles

| Parish | Environment | Group or cycle | Detail |
| --- | --- | --- | --- |
| Demo Parish A (`demo-a`) | Preview | Group **Demo Group / Grupo Demo** | Created by Demo Admin. Assigned to the coordinator and the catechist. |
| Demo Parish A (`demo-a`) | Preview | Cycle | None recorded. |
| Demo Parish A (`demo-a`) | Local | Group **English adults / Adultos en inglés** | Active. |
| Demo Parish A (`demo-a`) | Local | Cycle **OCIA 2027–2028** | 1 Sep 2027–31 May 2028, at-risk threshold 75, current. |
| Exit Parish (`exit-parish`) | Local | Group **English adults / Adultos en inglés** | Assigned to the coordinator and the catechist. |
| Exit Parish (`exit-parish`) | Local | Cycle | None recorded. |
| Demo Parish B (`demo-b`) | Local | Group or cycle | None recorded. |
| Console Check (`console-check`) | Local | Group or cycle | None recorded. |

`supabase/seed.sql` creates the two local parishes and their settings only. It does not create users, groups, or cycles. Preview does not run that file.

## Service sender addresses

| Address | Environment | Use |
| --- | --- | --- |
| `Catecheo <no-reply@catecheo.com>` | Preview (Resend) | Invitation mail. The Dec 5 exit received this sender. Replies are dropped by Cloudflare Email Routing. |

Local invitation mail does not use that address. It is posted to Mailpit when `MAILPIT_URL` is set.

`support@catecheo.com` forwards to `ivanjr@sousacloud.com` through Cloudflare Email Routing. It is not a Catecheo login and it does not send app mail.
