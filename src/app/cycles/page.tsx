import { notFound } from "next/navigation";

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
import { addCycle, chooseCurrentCycle, hideCycle } from "@/lib/parish-actions";
import { listCycles } from "@/lib/parish-store";

export const instant = false;

export default async function CyclesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; created?: string; updated?: string; archived?: string }>;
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

  const cycles = await withTenant(
    { tenantId: ctx.tenant.id, userId: ctx.user.id, role: ctx.membership.role },
    (tx) => listCycles(tx),
  );
  const active = cycles.filter((cycle) => !cycle.archivedAt);
  const archived = cycles.filter((cycle) => cycle.archivedAt);
  const params = await searchParams;
  const notice =
    params.created === "1"
      ? copy.cycleCreated
      : params.updated === "1"
        ? copy.cycleUpdated
        : params.archived === "1"
          ? copy.cycleArchived
          : null;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.cyclesTitle}</h1>
        <p className="text-base leading-7 text-muted-foreground">{copy.cyclesBody}</p>
        <ParishNav current="cycles" labels={copy.nav} />
      </div>
      {notice ? (
        <p className="text-base" role="status">
          {notice}
        </p>
      ) : null}
      {params.error === "invalid" ? (
        <p className="text-base text-destructive" role="alert">
          {copy.cycleInvalid}
        </p>
      ) : null}
      <form action={addCycle} className="flex flex-col gap-4">
        <Field label={copy.cycleName} htmlFor="name">
          <Input name="name" required maxLength={120} />
        </Field>
        <Field label={copy.starts} htmlFor="start_date">
          <Input name="start_date" type="date" required />
        </Field>
        <Field label={copy.ends} htmlFor="end_date">
          <Input name="end_date" type="date" required />
        </Field>
        <Field label={copy.threshold} htmlFor="threshold" hint={copy.thresholdHint}>
          <Input name="threshold" type="number" min={1} max={100} placeholder="75" />
        </Field>
        <Button type="submit">{copy.createCycle}</Button>
      </form>
      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold tracking-tight">{copy.active}</h2>
        {active.length === 0 ? (
          <p className="text-base leading-7 text-muted-foreground">{copy.cyclesEmpty}</p>
        ) : (
          <ul className="flex flex-col">
            {active.map((cycle) => (
              <li
                key={cycle.id}
                className="flex flex-col gap-3 border-b py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-base">
                    {cycle.name}
                    {cycle.isCurrent ? ` · ${copy.current}` : ""}
                  </p>
                  <p className="text-base text-muted-foreground">
                    {cycle.startDate} – {cycle.endDate}
                    {" · "}
                    {copy.threshold} {cycle.threshold}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {cycle.isCurrent ? null : (
                    <form action={chooseCurrentCycle}>
                      <input type="hidden" name="cycle_id" value={cycle.id} />
                      <Button type="submit" variant="outline">
                        {copy.makeCurrent}
                      </Button>
                    </form>
                  )}
                  <form action={hideCycle}>
                    <input type="hidden" name="cycle_id" value={cycle.id} />
                    <Button type="submit" variant="outline">
                      {copy.archive}
                    </Button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {archived.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold tracking-tight">{copy.archivedList}</h2>
          <ul className="flex flex-col">
            {archived.map((cycle) => (
              <li key={cycle.id} className="border-b py-4 text-base text-muted-foreground">
                {cycle.name}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
