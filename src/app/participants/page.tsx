import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ParticipantPhoto } from "@/app/participants/participant-photo";
import { DataList } from "@/components/data-list";
import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDictionary } from "@/i18n/get-dictionary";
import { getLocale } from "@/i18n/get-locale";
import { can } from "@/lib/authz";
import { withTenant } from "@/lib/db";
import { getHostContext } from "@/lib/get-host-context";
import { getTenantContext } from "@/lib/get-tenant-context";
import { groupLabel } from "@/lib/invitation";
import { addPerson } from "@/lib/participant-actions";
import {
  parseLanguageFilter,
  parseParticipantSearch,
  participantSearchPattern,
  participantsListSearch,
} from "@/lib/participant";
import { searchParticipants } from "@/lib/participant-store";
import { listCycles, listGroups } from "@/lib/parish-store";

export const instant = false;

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function ParticipantsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; lang?: string; error?: string; edit?: string }>;
}) {
  const host = await getHostContext();
  if (host.area !== "parish") notFound();
  const ctx = await getTenantContext();
  const locale = await getLocale();
  const dictionary = getDictionary(locale);
  const copy = dictionary.people;
  if (!ctx.user || !ctx.membership || !can(ctx, "view_participants")) {
    return (
      <div className="flex max-w-2xl flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{dictionary.auth.noAccessTitle}</h1>
        <p className="text-base leading-7">{dictionary.auth.noAccessBody}</p>
      </div>
    );
  }

  const params = await searchParams;
  const query = parseParticipantSearch(params.q ?? "") ?? "";
  const language = parseLanguageFilter(params.lang ?? "");
  const listSearch = participantsListSearch(query, language);
  if (params.edit && UUID.test(params.edit)) {
    redirect(`/participants/${params.edit}${listSearch}`);
  }
  const pattern = participantSearchPattern(query);
  const session = { tenantId: ctx.tenant.id, userId: ctx.user.id, role: ctx.membership.role };
  const data = await withTenant(session, async (tx) => ({
    people: await searchParticipants(tx, {
      query,
      pattern,
      groupIds: ctx.groupIds,
      language: language || null,
    }),
    cycles: await listCycles(tx),
    groups: await listGroups(tx),
  }));
  const cycles = data.cycles.filter((cycle) => !cycle.archivedAt);
  const groups = data.groups.filter((group) => {
    if (group.archivedAt) return false;
    return ctx.groupIds === "ALL" || ctx.groupIds.includes(group.id);
  });
  const canEnroll = can(ctx, "enroll_participant");
  const ready = cycles.length > 0 && groups.length > 0;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-base leading-7 text-muted-foreground">{copy.body}</p>
      </div>
      {params.error === "invalid" ? (
        <p className="text-base text-destructive" role="alert">{copy.invalid}</p>
      ) : null}
      <form action="/participants" className="flex flex-col gap-4 lg:flex-row lg:items-end">
        <div className="min-w-0 flex-1">
          <Field label={copy.query} htmlFor="q">
            <Input id="q" name="q" defaultValue={query} maxLength={80} />
          </Field>
        </div>
        <div className="min-w-0 lg:w-52">
          <Field label={copy.language} htmlFor="lang">
            <select id="lang" name="lang" className={selectClass} defaultValue={language}>
              <option value="">{copy.allLanguages}</option>
              <option value="en">{dictionary.language.english}</option>
              <option value="es">{dictionary.language.spanish}</option>
            </select>
          </Field>
        </div>
        <Button type="submit" className="w-full lg:w-auto">{copy.search}</Button>
      </form>
      <DataList
        caption={copy.title}
        emptyLabel={copy.empty}
        rows={data.people}
        getRowKey={(person) => person.id}
        columns={[
          {
            id: "name",
            header: copy.query,
            primary: true,
            cell: (person) => (
              <Link href={personHref(person.id, listSearch)} className="flex min-w-0 items-center gap-3 underline-offset-4 hover:underline">
                <ParticipantPhoto
                  participantId={person.id}
                  firstName={person.firstName}
                  lastName={person.lastName}
                  photoPath={person.photoPath}
                  updatedAt={person.updatedAt}
                  size="sm"
                />
                <span className="min-w-0 break-words">
                  {person.firstName} {person.lastName}
                  {person.preferredName ? ` (${person.preferredName})` : ""}
                </span>
              </Link>
            ),
          },
          {
            id: "language",
            header: copy.language,
            cell: (person) => (person.language === "es" ? dictionary.language.spanish : dictionary.language.english),
          },
          {
            id: "contact",
            header: copy.contact,
            cell: (person) => [person.email, person.phone].filter(Boolean).join(" · ") || "—",
          },
          {
            id: "enrollment",
            header: copy.enrollment,
            cell: (person) =>
              person.enrollments
                .map(
                  (enrollment) =>
                    `${enrollment.cycleName} · ${groupLabel(enrollment.groupName, locale)} · ${copy.statuses[enrollment.status]}`,
                )
                .join("; "),
          },
          {
            id: "open",
            header: copy.open,
            cell: (person) => (
              <Button asChild variant="outline">
                <Link href={personHref(person.id, listSearch)}>{copy.open}</Link>
              </Button>
            ),
          },
        ]}
      />
      {canEnroll ? (
        <section className="flex flex-col gap-4">
          <h2 className="text-xl font-semibold tracking-tight">{copy.addTitle}</h2>
          {ready ? (
            <form action={addPerson} className="flex flex-col gap-4">
              <Field label={copy.firstName} htmlFor="first_name">
                <Input name="first_name" autoComplete="given-name" required maxLength={80} />
              </Field>
              <Field label={copy.lastName} htmlFor="last_name">
                <Input name="last_name" autoComplete="family-name" required maxLength={80} />
              </Field>
              <Field label={copy.preferredName} htmlFor="preferred_name">
                <Input name="preferred_name" maxLength={80} />
              </Field>
              <Field label={copy.email} htmlFor="email">
                <Input name="email" type="email" autoComplete="email" />
              </Field>
              <Field label={copy.phone} htmlFor="phone">
                <Input name="phone" type="tel" autoComplete="tel" maxLength={40} />
              </Field>
              <Field label={copy.birthDate} htmlFor="birth_date">
                <Input name="birth_date" type="date" />
              </Field>
              <Field label={copy.language} htmlFor="language">
                <select id="language" name="language" className={selectClass} defaultValue={ctx.tenant.defaultLocale}>
                  <option value="en">{dictionary.language.english}</option>
                  <option value="es">{dictionary.language.spanish}</option>
                </select>
              </Field>
              <Field label={copy.cycle} htmlFor="cycle_id">
                <select id="cycle_id" name="cycle_id" className={selectClass} defaultValue={cycles.find((cycle) => cycle.isCurrent)?.id ?? cycles[0]?.id}>
                  {cycles.map((cycle) => (
                    <option key={cycle.id} value={cycle.id}>{cycle.name}</option>
                  ))}
                </select>
              </Field>
              <Field label={copy.group} htmlFor="group_id">
                <select id="group_id" name="group_id" className={selectClass} defaultValue={groups[0]?.id}>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>{groupLabel(group.name, locale)}</option>
                  ))}
                </select>
              </Field>
              <Field label={copy.status} htmlFor="status">
                <select id="status" name="status" className={selectClass} defaultValue="active">
                  {Object.entries(copy.statuses).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </Field>
              <Button type="submit">{copy.save}</Button>
            </form>
          ) : (
            <p className="text-base leading-7">{copy.needProgram}</p>
          )}
        </section>
      ) : null}
    </div>
  );
}

function personHref(id: string, listSearch: string): string {
  return `/participants/${id}${listSearch}`;
}
