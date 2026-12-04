import { notFound } from "next/navigation";

import { CheckList } from "@/components/check-list";
import { InviteForm } from "@/components/invite-form";
import { ParishNav } from "@/components/parish-nav";
import { Button } from "@/components/ui/button";
import { getDictionary } from "@/i18n/get-dictionary";
import { getLocale } from "@/i18n/get-locale";
import { can } from "@/lib/authz";
import { withTenant } from "@/lib/db";
import { getHostContext } from "@/lib/get-host-context";
import { getTenantContext } from "@/lib/get-tenant-context";
import { inviteStaff, revokeStaffInvitation } from "@/lib/invitation-actions";
import { groupLabel } from "@/lib/invitation";
import { saveAssignment } from "@/lib/parish-actions";
import { listParishStaff } from "@/lib/parish-store";
import { listInviteGroups, listOpenInvitations } from "@/lib/invitation-store";

export const instant = false;

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; sent?: string; revoked?: string; groups?: string }>;
}) {
  const host = await getHostContext();
  if (host.area !== "parish") notFound();

  const ctx = await getTenantContext();
  const dictionary = getDictionary(await getLocale());
  const copy = dictionary.staff;
  if (!ctx.user || !ctx.membership || !can(ctx, "invite_staff")) {
    return (
      <div className="flex max-w-2xl flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{dictionary.auth.noAccessTitle}</h1>
        <p className="text-base leading-7">{dictionary.auth.noAccessBody}</p>
      </div>
    );
  }

  const params = await searchParams;
  const locale = ctx.user.locale;
  const session = {
    tenantId: ctx.tenant.id,
    userId: ctx.user.id,
    role: ctx.membership.role,
  };
  const { groups, invitations, staff } = await withTenant(session, async (tx) => {
    return {
      groups: await listInviteGroups(tx),
      invitations: await listOpenInvitations(tx),
      staff: await listParishStaff(tx),
    };
  });
  const notice =
    params.sent === "1"
      ? copy.sent
      : params.revoked === "1"
        ? copy.revoked
        : params.groups === "1"
          ? copy.groupsSaved
          : null;
  const error =
    params.error === "member"
      ? copy.alreadyMember
      : params.error === "mail"
        ? copy.mailFailed
        : params.error === "invalid"
          ? copy.invalid
          : null;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-base leading-7 text-muted-foreground">{copy.body}</p>
        <ParishNav current="staff" labels={dictionary.parish.nav} />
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
      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold tracking-tight">{copy.people}</h2>
        {staff.length === 0 ? (
          <p className="text-base leading-7 text-muted-foreground">{copy.peopleEmpty}</p>
        ) : (
          <ul className="flex flex-col">
            {staff.map((person) => {
              const name = `${person.firstName} ${person.lastName}`.trim();
              return (
                <li key={person.membershipId} className="flex flex-col gap-3 border-b py-4">
                  <div>
                    <p className="text-base">{name || person.email}</p>
                    <p className="text-base text-muted-foreground">
                      {person.email}
                      {" · "}
                      {dictionary.auth.roles[person.role]}
                    </p>
                  </div>
                  {person.role === "parish_admin" ? (
                    <p className="text-base text-muted-foreground">{copy.allGroups}</p>
                  ) : (
                    <form action={saveAssignment} className="flex flex-col gap-3">
                      <input type="hidden" name="membership_id" value={person.membershipId} />
                      <label className="flex flex-col gap-2 text-base">
                        {copy.role}
                        <select
                          name="role"
                          defaultValue={person.role}
                          className="h-11 w-full rounded-md border border-input bg-transparent px-3 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        >
                          <option value="coordinator">{dictionary.auth.roles.coordinator}</option>
                          <option value="catechist">{dictionary.auth.roles.catechist}</option>
                        </select>
                      </label>
                      {groups.length === 0 ? (
                        <p className="text-base text-muted-foreground">{copy.noGroups}</p>
                      ) : (
                        <CheckList
                          name="group_id"
                          legend={copy.groups}
                          selectAllLabel={copy.selectAll}
                          options={groups.map((group) => ({
                            id: group.id,
                            label: groupLabel(group.name, locale) || group.id,
                          }))}
                          initiallySelected={person.groupIds}
                        />
                      )}
                      <Button type="submit" variant="outline">
                        {copy.saveGroups}
                      </Button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <InviteForm
        action={inviteStaff}
        emailLabel={dictionary.auth.email}
        roleLabel={copy.role}
        groupsLabel={copy.groups}
        groupsHint={copy.groupsHint}
        adminHint={copy.adminHint}
        noGroups={copy.noGroups}
        selectAllLabel={copy.selectAll}
        submitLabel={copy.invite}
        roles={dictionary.auth.roles}
        groups={groups.map((group) => ({
          id: group.id,
          label: groupLabel(group.name, locale) || group.id,
        }))}
      />
      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold tracking-tight">{copy.pending}</h2>
        {invitations.length === 0 ? (
          <p className="text-base leading-7 text-muted-foreground">{copy.pendingEmpty}</p>
        ) : (
          <ul className="flex flex-col">
            {invitations.map((invitation) => (
              <li
                key={invitation.id}
                className="flex flex-col gap-3 border-b py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex flex-col gap-1">
                  <p className="text-base">{invitation.email}</p>
                  <p className="text-base text-muted-foreground">
                    {dictionary.auth.roles[invitation.role]}
                    {" · "}
                    {invitation.expired ? copy.expired : copy.expires}{" "}
                    {formatWhen(invitation.expiresAt, locale, ctx.tenant.timezone)}
                  </p>
                </div>
                <form action={revokeStaffInvitation}>
                  <input type="hidden" name="invitation_id" value={invitation.id} />
                  <Button type="submit" variant="outline">
                    {copy.revoke}
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function formatWhen(date: Date, locale: "en" | "es", timeZone: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date);
  }
}
