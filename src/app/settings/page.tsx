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
import { saveSettings } from "@/lib/parish-actions";
import { readParishSettings } from "@/lib/parish-store";

export const instant = false;

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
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

  const settings = await withTenant(
    { tenantId: ctx.tenant.id, userId: ctx.user.id, role: ctx.membership.role },
    (tx) => readParishSettings(tx),
  );
  const params = await searchParams;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.settingsTitle}</h1>
        <p className="text-base leading-7 text-muted-foreground">{copy.settingsBody}</p>
        <ParishNav current="settings" labels={copy.nav} />
      </div>
      {params.saved === "1" ? (
        <p className="text-base" role="status">
          {copy.saved}
        </p>
      ) : null}
      {params.error === "invalid" ? (
        <p className="text-base text-destructive" role="alert">
          {copy.invalid}
        </p>
      ) : null}
      <form action={saveSettings} className="flex flex-col gap-4">
        <Field label={copy.nameEn} htmlFor="name_en">
          <Input name="name_en" defaultValue={settings.nameEn} required maxLength={120} />
        </Field>
        <Field label={copy.nameEs} htmlFor="name_es">
          <Input name="name_es" defaultValue={settings.nameEs} required maxLength={120} />
        </Field>
        <Field label={copy.contactEmail} htmlFor="contact_email">
          <Input name="contact_email" type="email" defaultValue={settings.contactEmail} autoComplete="email" />
        </Field>
        <Field label={copy.contactPhone} htmlFor="contact_phone">
          <Input name="contact_phone" type="tel" defaultValue={settings.contactPhone} autoComplete="tel" maxLength={40} />
        </Field>
        <Field label={copy.address} htmlFor="address">
          <Input name="address" defaultValue={settings.address} autoComplete="street-address" maxLength={200} />
        </Field>
        <Field label={copy.website} htmlFor="website">
          <Input name="website" type="url" defaultValue={settings.website} maxLength={300} />
        </Field>
        <Button type="submit">{copy.save}</Button>
      </form>
    </div>
  );
}
