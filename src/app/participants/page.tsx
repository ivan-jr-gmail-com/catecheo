import Link from "next/link";
import { notFound } from "next/navigation";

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
import { addEnrollment, addPerson, saveEnrollment, savePerson } from "@/lib/participant-actions";
import { parseParticipantSearch, participantSearchPattern } from "@/lib/participant";
import { searchParticipants } from "@/lib/participant-store";
import { listCycles, listGroups } from "@/lib/parish-store";

export const instant = false;

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring";

export default async function ParticipantsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    error?: string;
    created?: string;
    enrolled?: string;
    updated?: string;
    enrollment?: string;
    edit?: string;
  }>;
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
  const pattern = participantSearchPattern(query);
  const session = { tenantId: ctx.tenant.id, userId: ctx.user.id, role: ctx.membership.role };
  const data = await withTenant(session, async (tx) => ({
    people: await searchParticipants(tx, { query, pattern, groupIds: ctx.groupIds }),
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
  const editId = params.edit && UUID.test(params.edit) ? params.edit : "";
  const editing = canEnroll ? data.people.find((person) => person.id === editId) : undefined;
  const listHref = peopleHref(query);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-base leading-7 text-muted-foreground">{copy.body}</p>
      </div>
      {params.created === "1" ? <p className="text-base" role="status">{copy.created}</p> : null}
      {params.enrolled === "1" ? <p className="text-base" role="status">{copy.enrolled}</p> : null}
      {params.updated === "1" ? <p className="text-base" role="status">{copy.updated}</p> : null}
      {params.enrollment === "1" ? <p className="text-base" role="status">{copy.enrollmentUpdated}</p> : null}
      {params.error === "invalid" ? (
        <p className="text-base text-destructive" role="alert">{copy.invalid}</p>
      ) : null}
      <form action="/participants" className="flex flex-col gap-4 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Field label={copy.query} htmlFor="q">
            <Input name="q" defaultValue={query} maxLength={80} />
          </Field>
        </div>
        <Button type="submit">{copy.search}</Button>
      </form>
      {editing ? (
        <section className="flex max-w-2xl flex-col gap-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-xl font-semibold tracking-tight">
              {editing.firstName} {editing.lastName}
            </h2>
            <Button asChild variant="outline">
              <Link href={listHref}>{copy.back}</Link>
            </Button>
          </div>
          <form action={savePerson} className="flex flex-col gap-4">
            <h3 className="text-lg font-semibold tracking-tight">{copy.editTitle}</h3>
            <input type="hidden" name="participant_id" value={editing.id} />
            <input type="hidden" name="edit" value={editing.id} />
            <input type="hidden" name="q" value={query} />
            <Field label={copy.firstName} htmlFor="edit_first_name">
              <Input name="first_name" defaultValue={editing.firstName} required maxLength={80} />
            </Field>
            <Field label={copy.lastName} htmlFor="edit_last_name">
              <Input name="last_name" defaultValue={editing.lastName} required maxLength={80} />
            </Field>
            <Field label={copy.preferredName} htmlFor="edit_preferred_name">
              <Input name="preferred_name" defaultValue={editing.preferredName} maxLength={80} />
            </Field>
            <Field label={copy.email} htmlFor="edit_email">
              <Input name="email" type="email" defaultValue={editing.email} />
            </Field>
            <Field label={copy.phone} htmlFor="edit_phone">
              <Input name="phone" type="tel" defaultValue={editing.phone} maxLength={40} />
            </Field>
            <Field label={copy.birthDate} htmlFor="edit_birth_date">
              <Input name="birth_date" type="date" defaultValue={editing.birthDate} />
            </Field>
            <Field label={copy.language} htmlFor="edit_language">
              <select name="language" className={selectClass} defaultValue={editing.language}>
                <option value="en">{dictionary.language.english}</option>
                <option value="es">{dictionary.language.spanish}</option>
              </select>
            </Field>
            <Button type="submit">{copy.saveEdit}</Button>
          </form>
          <ul className="flex flex-col gap-4">
            {editing.enrollments.map((enrollment) => (
              <li key={enrollment.id} className="flex flex-col gap-3 rounded-lg border p-4">
                <p className="text-base">
                  {enrollment.cycleName} · {groupLabel(enrollment.groupName, locale)} ·{" "}
                  {copy.statuses[enrollment.status]}
                </p>
                {ready ? (
                  <form action={saveEnrollment} className="grid gap-3 sm:grid-cols-2">
                    <input type="hidden" name="participant_id" value={editing.id} />
                    <input type="hidden" name="enrollment_id" value={enrollment.id} />
                    <input type="hidden" name="edit" value={editing.id} />
                    <input type="hidden" name="q" value={query} />
                    <p className="text-base text-muted-foreground sm:col-span-2">{copy.enrollmentHint}</p>
                    <select
                      name="group_id"
                      className={selectClass}
                      defaultValue={enrollment.groupId}
                      aria-label={copy.group}
                    >
                      {groups.some((group) => group.id === enrollment.groupId) ? null : (
                        <option value={enrollment.groupId}>
                          {groupLabel(enrollment.groupName, locale)}
                        </option>
                      )}
                      {groups.map((group) => (
                        <option key={group.id} value={group.id}>
                          {groupLabel(group.name, locale)}
                        </option>
                      ))}
                    </select>
                    <select
                      name="status"
                      className={selectClass}
                      defaultValue={enrollment.status}
                      aria-label={copy.status}
                    >
                      {Object.entries(copy.statuses).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <Button type="submit">{copy.saveEnrollment}</Button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
          {ready ? (
            <form action={addEnrollment} className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="participant_id" value={editing.id} />
              <input type="hidden" name="edit" value={editing.id} />
              <input type="hidden" name="q" value={query} />
              <select name="cycle_id" className={selectClass} defaultValue={cycles.find((cycle) => cycle.isCurrent)?.id ?? cycles[0]?.id} aria-label={copy.cycle}>
                {cycles.map((cycle) => (
                  <option key={cycle.id} value={cycle.id}>{cycle.name}</option>
                ))}
              </select>
              <select name="group_id" className={selectClass} defaultValue={groups[0]?.id} aria-label={copy.group}>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>{groupLabel(group.name, locale)}</option>
                ))}
              </select>
              <select name="status" className={selectClass} defaultValue="active" aria-label={copy.status}>
                {Object.entries(copy.statuses).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
              <Button type="submit">{copy.enroll}</Button>
            </form>
          ) : null}
        </section>
      ) : (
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
              cell: (person) =>
                `${person.firstName} ${person.lastName}${person.preferredName ? ` (${person.preferredName})` : ""}`,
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
            ...(canEnroll
              ? [
                  {
                    id: "edit",
                    header: copy.edit,
                    cell: (person: (typeof data.people)[number]) => (
                      <Button asChild variant="outline">
                        <Link href={peopleHref(query, person.id)}>{copy.edit}</Link>
                      </Button>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}
      {canEnroll && !editing ? (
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

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function peopleHref(query: string, edit?: string): string {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (edit) params.set("edit", edit);
  const search = params.toString();
  return search ? `/participants?${search}` : "/participants";
}
