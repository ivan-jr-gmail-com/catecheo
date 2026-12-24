import Link from "next/link";
import { notFound } from "next/navigation";

import { ParticipantPhoto } from "@/app/participants/participant-photo";
import { RecordForms } from "@/app/participants/record-forms";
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
import {
  addEnrollment,
  saveEnrollment,
  saveDocumentFile,
  savePerson,
  savePhoto,
} from "@/lib/participant-actions";
import { parseLanguageFilter, parseParticipantSearch, participantsListSearch } from "@/lib/participant";
import { listDocuments } from "@/lib/participant-document-store";
import { emptyPastoral, emptySacraments } from "@/lib/participant-record";
import { readPastoralRecord, readSacramentRecord } from "@/lib/participant-record-store";
import { findParticipant } from "@/lib/participant-store";
import { listCycles, listGroups } from "@/lib/parish-store";

export const instant = false;

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const TABS = ["profile", "sacramental", "pastoral", "enrollment", "documents"] as const;
type Tab = (typeof TABS)[number];

export default async function ParticipantPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    q?: string;
    lang?: string;
    tab?: string;
    edit?: string;
    error?: string;
    created?: string;
    enrolled?: string;
    updated?: string;
    enrollment?: string;
    sacraments?: string;
    pastoral?: string;
    photo?: string;
    document?: string;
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

  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const queryParams = await searchParams;
  const query = parseParticipantSearch(queryParams.q ?? "") ?? "";
  const language = parseLanguageFilter(queryParams.lang ?? "");
  const listSearch = participantsListSearch(query, language);
  const canEdit = can(ctx, "enroll_participant");
  const canEditRecords = can(ctx, "edit_records");
  const requested = TABS.includes(queryParams.tab as Tab) ? (queryParams.tab as Tab) : "profile";
  const tab: Tab =
    (requested === "sacramental" || requested === "pastoral" || requested === "documents") && !canEditRecords
      ? "profile"
      : requested;
  const editing = canEdit && queryParams.edit === "1" && tab === "profile";
  const session = { tenantId: ctx.tenant.id, userId: ctx.user.id, role: ctx.membership.role };
  const data = await withTenant(session, async (tx) => {
    const person = await findParticipant(tx, id, ctx.groupIds);
    if (!person) return null;
    return {
      person,
      cycles: await listCycles(tx),
      groups: await listGroups(tx),
      sacraments: canEditRecords ? await readSacramentRecord(tx, person.id) : null,
      pastoral: canEditRecords ? await readPastoralRecord(tx, person.id) : null,
      documents: canEditRecords ? await listDocuments(tx, person.id, ctx.groupIds) : [],
    };
  });
  if (!data) notFound();

  const person = data.person;
  const cycles = data.cycles.filter((cycle) => !cycle.archivedAt);
  const groups = data.groups.filter((group) => {
    if (group.archivedAt) return false;
    return ctx.groupIds === "ALL" || ctx.groupIds.includes(group.id);
  });
  const ready = cycles.length > 0 && groups.length > 0;
  const listHref = `/participants${listSearch}`;
  const fullName = `${person.firstName} ${person.lastName}`;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <p className="text-sm text-muted-foreground">
        <Link href={listHref} className="underline-offset-4 hover:underline">{copy.title}</Link>
        {" · "}
        {fullName}
      </p>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <ParticipantPhoto
          participantId={person.id}
          firstName={person.firstName}
          lastName={person.lastName}
          photoPath={person.photoPath}
          updatedAt={person.updatedAt}
          size="lg"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{fullName}</h1>
          {person.preferredName ? (
            <p className="text-base text-muted-foreground">
              {copy.goesBy} {person.preferredName}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <span className="rounded-full bg-card px-3 py-1 text-sm">
              {person.language === "es" ? dictionary.language.spanish : dictionary.language.english}
            </span>
            {person.enrollments.map((enrollment) => (
              <span key={enrollment.id} className="rounded-full bg-card px-3 py-1 text-sm">
                {groupLabel(enrollment.groupName, locale)} · {copy.statuses[enrollment.status]}
              </span>
            ))}
          </div>
        </div>
      </div>
      {canEdit ? (
        <form action={savePhoto} className="flex max-w-md flex-col gap-3">
          <input type="hidden" name="participant_id" value={person.id} />
          <input type="hidden" name="tab" value={tab} />
          <input type="hidden" name="q" value={query} />
          <input type="hidden" name="lang" value={language} />
          <Field label={person.photoPath ? copy.changePhoto : copy.addPhoto} htmlFor="photo" hint={copy.photoHint}>
            <Input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required />
          </Field>
          <Button type="submit">{copy.savePhoto}</Button>
        </form>
      ) : person.photoPath ? null : (
        <p className="text-base text-muted-foreground">{copy.noPhoto}</p>
      )}
      {queryParams.created === "1" ? <p className="text-base" role="status">{copy.created}</p> : null}
      {queryParams.photo === "1" ? <p className="text-base" role="status">{copy.photoSaved}</p> : null}
      {queryParams.updated === "1" ? <p className="text-base" role="status">{copy.updated}</p> : null}
      {queryParams.enrolled === "1" ? <p className="text-base" role="status">{copy.enrolled}</p> : null}
      {queryParams.enrollment === "1" ? <p className="text-base" role="status">{copy.enrollmentUpdated}</p> : null}
      {queryParams.sacraments === "1" ? <p className="text-base" role="status">{copy.sacramentsSaved}</p> : null}
      {queryParams.pastoral === "1" ? <p className="text-base" role="status">{copy.pastoralSaved}</p> : null}
      {queryParams.document === "1" ? <p className="text-base" role="status">{copy.documentSaved}</p> : null}
      {queryParams.error === "invalid" ? (
        <p className="text-base text-destructive" role="alert">{copy.invalid}</p>
      ) : null}
      {queryParams.error === "photo" ? (
        <p className="text-base text-destructive" role="alert">{copy.photoInvalid}</p>
      ) : null}
      {queryParams.error === "document" ? (
        <p className="text-base text-destructive" role="alert">{copy.documentInvalid}</p>
      ) : null}
      <nav className="flex flex-wrap gap-4 border-b" aria-label={copy.sections}>
        <TabLink href={personHref(person.id, query, language, "profile")} active={tab === "profile"}>{copy.tabProfile}</TabLink>
        {canEditRecords ? (
          <TabLink href={personHref(person.id, query, language, "sacramental")} active={tab === "sacramental"}>{copy.tabSacramental}</TabLink>
        ) : null}
        {canEditRecords ? (
          <TabLink href={personHref(person.id, query, language, "pastoral")} active={tab === "pastoral"}>{copy.tabPastoral}</TabLink>
        ) : null}
        <TabLink href={personHref(person.id, query, language, "enrollment")} active={tab === "enrollment"}>{copy.tabEnrollment}</TabLink>
        {canEditRecords ? (
          <TabLink href={personHref(person.id, query, language, "documents")} active={tab === "documents"}>{copy.tabDocuments}</TabLink>
        ) : null}
      </nav>
      {tab === "profile" ? (
        editing ? (
          <form action={savePerson} className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold tracking-tight">{copy.editTitle}</h2>
            <input type="hidden" name="participant_id" value={person.id} />
            <input type="hidden" name="tab" value="profile" />
            <input type="hidden" name="q" value={query} />
            <input type="hidden" name="lang" value={language} />
            <Field label={copy.firstName} htmlFor="edit_first_name">
              <Input name="first_name" defaultValue={person.firstName} required maxLength={80} />
            </Field>
            <Field label={copy.lastName} htmlFor="edit_last_name">
              <Input name="last_name" defaultValue={person.lastName} required maxLength={80} />
            </Field>
            <Field label={copy.preferredName} htmlFor="edit_preferred_name">
              <Input name="preferred_name" defaultValue={person.preferredName} maxLength={80} />
            </Field>
            <Field label={copy.email} htmlFor="edit_email">
              <Input name="email" type="email" defaultValue={person.email} />
            </Field>
            <Field label={copy.phone} htmlFor="edit_phone">
              <Input name="phone" type="tel" defaultValue={person.phone} maxLength={40} />
            </Field>
            <Field label={copy.birthDate} htmlFor="edit_birth_date">
              <Input name="birth_date" type="date" defaultValue={person.birthDate} />
            </Field>
            <Field label={copy.language} htmlFor="edit_language">
              <select name="language" className={selectClass} defaultValue={person.language}>
                <option value="en">{dictionary.language.english}</option>
                <option value="es">{dictionary.language.spanish}</option>
              </select>
            </Field>
            <div className="flex flex-wrap gap-3">
              <Button type="submit">{copy.saveEdit}</Button>
              <Button asChild variant="outline">
                <Link href={personHref(person.id, query, language, "profile")}>{copy.cancel}</Link>
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-6">
            {canEdit ? (
              <div>
                <Button asChild variant="outline">
                  <Link href={personHref(person.id, query, language, "profile", true)}>{copy.edit}</Link>
                </Button>
              </div>
            ) : null}
            <section className="flex flex-col gap-1">
              <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">{copy.identity}</h2>
              <dl>
                <Detail label={copy.fullName} value={fullName} />
                <Detail label={copy.preferredName} value={person.preferredName} />
                <Detail label={copy.birthDate} value={person.birthDate} />
                <Detail
                  label={copy.language}
                  value={person.language === "es" ? dictionary.language.spanish : dictionary.language.english}
                />
              </dl>
            </section>
            <section className="flex flex-col gap-1">
              <h2 className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">{copy.contact}</h2>
              <dl>
                <Detail label={copy.phone} value={person.phone} />
                <Detail label={copy.email} value={person.email} />
              </dl>
            </section>
          </div>
        )
      ) : null}
      {tab === "sacramental" && data.sacraments ? (
        <RecordForms
          participantId={person.id}
          query={query}
          language={language}
          sacraments={data.sacraments}
          pastoral={data.pastoral ?? emptyPastoral}
          copy={copy}
          section="sacramental"
        />
      ) : null}
      {tab === "pastoral" && data.pastoral ? (
        <RecordForms
          participantId={person.id}
          query={query}
          language={language}
          sacraments={data.sacraments ?? emptySacraments}
          pastoral={data.pastoral}
          copy={copy}
          section="pastoral"
        />
      ) : null}
      {tab === "documents" ? (
        <div className="flex flex-col gap-6">
          <form action={saveDocumentFile} className="flex max-w-md flex-col gap-4">
            <h2 className="text-lg font-semibold tracking-tight">{copy.documentsTitle}</h2>
            <input type="hidden" name="participant_id" value={person.id} />
            <input type="hidden" name="tab" value="documents" />
            <input type="hidden" name="q" value={query} />
            <input type="hidden" name="lang" value={language} />
            <Field label={copy.documentType} htmlFor="document_type">
              <select id="document_type" name="document_type" className={selectClass} defaultValue="other">
                {Object.entries(copy.documentTypes).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </Field>
            <Field label={copy.documentFile} htmlFor="document" hint={copy.documentHint}>
              <Input id="document" name="document" type="file" accept="application/pdf,image/jpeg,image/png" required />
            </Field>
            <Button type="submit">{copy.saveDocument}</Button>
          </form>
          {data.documents.length === 0 ? (
            <p className="text-base text-muted-foreground">{copy.documentsEmpty}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {data.documents.map((document) => (
                <li key={document.id} className="flex flex-col gap-1 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-base font-semibold">{document.fileName}</p>
                    <p className="text-sm text-muted-foreground">{copy.documentTypes[document.type]}</p>
                  </div>
                  <Button asChild variant="outline">
                    <a href={`/participants/${person.id}/documents/${document.id}`}>{copy.downloadDocument}</a>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
      {tab === "enrollment" ? (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-4">
            {person.enrollments.map((enrollment) => (
              <li key={enrollment.id} className="flex flex-col gap-3 rounded-lg border p-4">
                <p className="text-base">
                  {enrollment.cycleName} · {groupLabel(enrollment.groupName, locale)} ·{" "}
                  {copy.statuses[enrollment.status]}
                </p>
                {canEdit && ready ? (
                  <form action={saveEnrollment} className="grid gap-3 sm:grid-cols-2">
                    <input type="hidden" name="participant_id" value={person.id} />
                    <input type="hidden" name="enrollment_id" value={enrollment.id} />
                    <input type="hidden" name="tab" value="enrollment" />
                    <input type="hidden" name="q" value={query} />
                    <input type="hidden" name="lang" value={language} />
                    <p className="text-base text-muted-foreground sm:col-span-2">{copy.enrollmentHint}</p>
                    <select name="group_id" className={selectClass} defaultValue={enrollment.groupId} aria-label={copy.group}>
                      {groups.some((group) => group.id === enrollment.groupId) ? null : (
                        <option value={enrollment.groupId}>{groupLabel(enrollment.groupName, locale)}</option>
                      )}
                      {groups.map((group) => (
                        <option key={group.id} value={group.id}>{groupLabel(group.name, locale)}</option>
                      ))}
                    </select>
                    <select name="status" className={selectClass} defaultValue={enrollment.status} aria-label={copy.status}>
                      {Object.entries(copy.statuses).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                    <Button type="submit">{copy.saveEnrollment}</Button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
          {canEdit && ready ? (
            <form action={addEnrollment} className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="participant_id" value={person.id} />
              <input type="hidden" name="tab" value="enrollment" />
              <input type="hidden" name="q" value={query} />
              <input type="hidden" name="lang" value={language} />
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
        </div>
      ) : null}
    </div>
  );
}

function TabLink({ href, active, children }: { href: string; active: boolean; children: string }) {
  return (
    <Link
      href={href}
      className={
        active
          ? "border-b-2 border-navy pb-2 text-base font-semibold"
          : "pb-2 text-base text-muted-foreground"
      }
      aria-current={active ? "page" : undefined}
    >
      {children}
    </Link>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 border-b py-3 sm:grid-cols-[12rem_1fr]">
      <dt className="text-base text-muted-foreground">{label}</dt>
      <dd className="text-base">{value || "—"}</dd>
    </div>
  );
}

function personHref(id: string, query: string, language: "" | "en" | "es", tab: Tab, edit = false): string {
  const params = new URLSearchParams(participantsListSearch(query, language).replace(/^\?/, ""));
  if (tab !== "profile") params.set("tab", tab);
  if (edit) params.set("edit", "1");
  const search = params.toString();
  return search ? `/participants/${id}?${search}` : `/participants/${id}`;
}
