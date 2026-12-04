import { notFound } from "next/navigation";

import { CheckList } from "@/components/check-list";
import { Field } from "@/components/field";
import { ParishNav } from "@/components/parish-nav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDictionary } from "@/i18n/get-dictionary";
import { getLocale } from "@/i18n/get-locale";
import { can } from "@/lib/authz";
import { withTenant } from "@/lib/db";
import { getHostContext } from "@/lib/get-host-context";
import { getTenantContext } from "@/lib/get-tenant-context";
import { groupLabel } from "@/lib/invitation";
import { addGroup, hideGroup } from "@/lib/parish-actions";
import { suggestedGroupAccess } from "@/lib/parish";
import { listGroups, listParishStaff } from "@/lib/parish-store";

export const instant = false;

const selectClass =
  "h-11 w-full rounded-md border border-input bg-transparent px-3 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export default async function GroupsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; created?: string; archived?: string }>;
}) {
  const host = await getHostContext();
  if (host.area !== "parish") notFound();
  const ctx = await getTenantContext();
  const dictionary = getDictionary(await getLocale());
  const copy = dictionary.parish;
  if (!ctx.user || !ctx.membership || !can(ctx, "manage_parish")) {
    return (
      <div className="flex max-w-2xl flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{dictionary.auth.noAccessTitle}</h1>
        <p className="text-base leading-7">{dictionary.auth.noAccessBody}</p>
      </div>
    );
  }

  const locale = await getLocale();
  const { groups, staff } = await withTenant(
    { tenantId: ctx.tenant.id, userId: ctx.user.id, role: ctx.membership.role },
    async (tx) => ({
      groups: await listGroups(tx),
      staff: await listParishStaff(tx),
    }),
  );
  const active = groups.filter((group) => !group.archivedAt);
  const archived = groups.filter((group) => group.archivedAt);
  const people = staff.filter((person) => person.role !== "parish_admin" && person.status === "active");
  const suggested = suggestedGroupAccess(
    people.map((person) => ({
      membershipId: person.membershipId,
      role: person.role,
      groupIds: person.groupIds,
    })),
    active.map((group) => group.id),
  );
  const params = await searchParams;
  const notice = params.created === "1" ? copy.groupCreated : params.archived === "1" ? copy.groupArchived : null;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.groupsTitle}</h1>
        <p className="text-base leading-7 text-muted-foreground">{copy.groupsBody}</p>
        <ParishNav current="groups" labels={copy.nav} />
      </div>
      {notice ? (
        <p className="text-base" role="status">
          {notice}
        </p>
      ) : null}
      {params.error === "invalid" ? (
        <p className="text-base text-destructive" role="alert">
          {copy.groupInvalid}
        </p>
      ) : null}
      <form action={addGroup} className="flex flex-col gap-4">
        <Field label={copy.nameEn} htmlFor="name_en">
          <Input name="name_en" required maxLength={80} />
        </Field>
        <Field label={copy.nameEs} htmlFor="name_es">
          <Input name="name_es" required maxLength={80} />
        </Field>
        <Field label={copy.language} htmlFor="language">
          <select name="language" className={selectClass} defaultValue="en">
            <option value="en">{dictionary.language.english}</option>
            <option value="es">{dictionary.language.spanish}</option>
          </select>
        </Field>
        <CheckList
          name="membership_id"
          legend={copy.access}
          hint={copy.accessHint}
          selectAllLabel={dictionary.staff.selectAll}
          options={people.map((person) => ({
            id: person.membershipId,
            label: personLabel(person),
          }))}
          initiallySelected={suggested}
        />
        <Button type="submit">{copy.createGroup}</Button>
      </form>
      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold tracking-tight">{copy.active}</h2>
        {active.length === 0 ? (
          <p className="text-base leading-7 text-muted-foreground">{copy.groupsEmpty}</p>
        ) : (
          <ul className="flex flex-col">
            {active.map((group) => (
              <li
                key={group.id}
                className="flex flex-col gap-3 border-b py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-base">{groupLabel(group.name, locale) || group.id}</p>
                  <p className="text-base text-muted-foreground">
                    {group.language === "es" ? dictionary.language.spanish : dictionary.language.english}
                  </p>
                </div>
                <form action={hideGroup}>
                  <input type="hidden" name="group_id" value={group.id} />
                  <Button type="submit" variant="outline">
                    {copy.archive}
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
      {archived.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold tracking-tight">{copy.archivedList}</h2>
          <ul className="flex flex-col">
            {archived.map((group) => (
              <li key={group.id} className="border-b py-4 text-base text-muted-foreground">
                {groupLabel(group.name, locale) || group.id}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function personLabel(person: { firstName: string; lastName: string; email: string }): string {
  const name = `${person.firstName} ${person.lastName}`.trim();
  return name ? `${name} · ${person.email}` : person.email;
}
