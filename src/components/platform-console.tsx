import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDictionary } from "@/i18n/get-dictionary";
import { getLocale } from "@/i18n/get-locale";
import { appOrigin, labeledOrigin } from "@/lib/auth-redirect";
import { getAuthClaims } from "@/lib/auth-session";
import { getPrivilegedDatabase, withUser } from "@/lib/db";
import { fillTemplate } from "@/lib/invitation";
import { createParish, inviteFirstAdmin, setParishStatus } from "@/lib/platform-actions";
import { listPlatformAudit, listPlatformParishes } from "@/lib/platform-store";

const selectClass =
  "h-11 w-full rounded-md border border-input bg-transparent px-3 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export async function PlatformConsole({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; created?: string; sent?: string; updated?: string }>;
}) {
  const requestHost = (await headers()).get("host");
  const home = `${labeledOrigin(requestHost, "admin")}/`;
  const auth = await getAuthClaims();
  if (!auth) {
    redirect(`${appOrigin(requestHost)}/login?next=${encodeURIComponent(home)}`);
  }
  const allowed = await withUser(auth.id, async (tx) => {
    const rows = await tx<{ ok: boolean }[]>`select app.am_platform_admin() as ok`;
    return rows[0]?.ok === true;
  });

  const dictionary = getDictionary(await getLocale());
  const copy = dictionary.console;
  if (!allowed) {
    return (
      <div className="flex max-w-2xl flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-base leading-7">{copy.noAccess}</p>
      </div>
    );
  }

  const params = await searchParams;
  const locale = await getLocale();
  const db = getPrivilegedDatabase();
  const [parishes, audit] = await Promise.all([
    listPlatformParishes(db),
    listPlatformAudit(db),
  ]);
  const notice =
    params.created === "1" ? copy.created : params.sent === "1" ? copy.inviteSent : params.updated === "1" ? copy.updated : null;
  const error =
    params.error === "taken"
      ? copy.taken
      : params.error === "mail"
        ? copy.mailFailed
        : params.error === "invalid"
          ? copy.invalid
          : null;

  return (
    <div className="flex w-full flex-col gap-10">
      <div className="flex max-w-2xl flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-base leading-7 text-muted-foreground">{copy.body}</p>
      </div>
      {notice ? (
        <p className="text-base" role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="text-base text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <form action={createParish} className="grid max-w-2xl gap-4">
        <Field label={copy.name} htmlFor="name">
          <Input name="name" required />
        </Field>
        <Field label={copy.slug} htmlFor="slug" hint={copy.slugHint}>
          <Input name="slug" required autoCapitalize="none" spellCheck={false} />
        </Field>
        <Field label={copy.timezone} htmlFor="timezone" hint={copy.timezoneHint}>
          <Input name="timezone" defaultValue="America/Chicago" required />
        </Field>
        <Field label={copy.language} htmlFor="locale">
          <select name="locale" className={selectClass} defaultValue="en">
            <option value="en">{dictionary.language.english}</option>
            <option value="es">{dictionary.language.spanish}</option>
          </select>
        </Field>
        <Field label={copy.adminEmail} htmlFor="admin-email">
          <Input id="admin-email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Button type="submit">{copy.create}</Button>
      </form>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{copy.parishes}</h2>
        <ul className="flex flex-col gap-3">
          {parishes.map((parish) => (
            <li key={parish.id} className="flex flex-col gap-3 rounded-md border p-4">
              <div className="flex flex-col gap-1">
                <p className="text-base font-medium">{parish.name}</p>
                <p className="text-base text-muted-foreground">
                  {parish.slug}
                  {" · "}
                  {parish.status === "active" ? copy.active : copy.suspended}
                  {" · "}
                  {copy.staffCount} {parish.staffCount}
                </p>
              </div>
              {parish.adminCount === 0 && parish.pendingAdminEmail ? (
                <p className="text-base">
                  {fillTemplate(copy.pendingInvite, { email: parish.pendingAdminEmail })}
                </p>
              ) : null}
              {parish.adminCount === 0 && !parish.pendingAdminEmail ? (
                <form action={inviteFirstAdmin} className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <input type="hidden" name="tenant_id" value={parish.id} />
                  <div className="min-w-0 flex-1">
                    <Field label={copy.adminEmail} htmlFor={`invite-${parish.id}`}>
                      <Input id={`invite-${parish.id}`} name="email" type="email" required />
                    </Field>
                  </div>
                  <Button type="submit">{copy.inviteAdmin}</Button>
                </form>
              ) : null}
              <form action={setParishStatus}>
                <input type="hidden" name="parish_id" value={parish.id} />
                <input
                  type="hidden"
                  name="status"
                  value={parish.status === "active" ? "suspended" : "active"}
                />
                <Button type="submit" variant="outline">
                  {parish.status === "active" ? copy.suspend : copy.reactivate}
                </Button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{copy.audit}</h2>
        {audit.length === 0 ? (
          <p className="text-base text-muted-foreground">{copy.auditEmpty}</p>
        ) : (
          <ul className="flex flex-col">
            {audit.map((event, index) => (
              <li key={`${event.createdAt.toISOString()}-${index}`} className="border-b py-3">
                <p className="text-base">
                  {copy.actions[event.action as keyof typeof copy.actions] ?? event.action}
                  {event.slug ? ` · ${event.slug}` : ""}
                </p>
                <p className="text-base text-muted-foreground">
                  {formatWhen(event.createdAt, locale)}
                  {event.actorEmail ? ` · ${event.actorEmail}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function formatWhen(date: Date, locale: "en" | "es"): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Chicago",
  }).format(date);
}
