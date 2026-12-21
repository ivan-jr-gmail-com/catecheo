import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { getDictionary } from "@/i18n/get-dictionary";
import { getLocale } from "@/i18n/get-locale";
import { destinationAfterLogin } from "@/lib/auth-redirect";
import { PlatformConsole } from "@/components/platform-console";
import { can } from "@/lib/authz";
import { getAuthClaims, listMyParishes } from "@/lib/auth-session";
import { getHostContext } from "@/lib/get-host-context";
import { getTenantContext } from "@/lib/get-tenant-context";

// Parish lookup reads the database during the request. The layout opt-out does
// not cover this page, and Suspense around notFound() would answer 200.
export const instant = false;

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; created?: string; sent?: string; updated?: string }>;
}) {
  const host = await getHostContext();
  const dictionary = getDictionary(await getLocale());

  if (host.area === "parish") {
    const context = await getTenantContext();
    if (context.tenant.status === "suspended") {
      return (
        <div className="flex max-w-2xl flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {dictionary.suspended.title}
          </h1>
          <p className="text-base leading-7">{dictionary.suspended.body}</p>
        </div>
      );
    }
    if (!context.membership || !context.user) {
      return (
        <div className="flex max-w-2xl flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {dictionary.auth.noAccessTitle}
          </h1>
          <p className="text-base leading-7">{dictionary.auth.noAccessBody}</p>
        </div>
      );
    }
    return (
      <div className="flex max-w-2xl flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          {context.tenant.name}
        </h1>
        <p className="text-base leading-7 text-muted-foreground">
          {dictionary.auth.signedIn} {context.user.email}
        </p>
        <p className="text-base leading-7">
          {dictionary.auth.roles[context.membership.role]}
        </p>
        {can(context, "manage_parish") ? (
          <Link
            href="/settings"
            className="inline-flex h-11 items-center text-base underline-offset-4 hover:underline"
          >
            {dictionary.nav.parish}
          </Link>
        ) : null}
        {can(context, "view_participants") ? (
          <Link
            href="/participants"
            className="inline-flex h-11 items-center text-base underline-offset-4 hover:underline"
          >
            {dictionary.nav.people}
          </Link>
        ) : null}
        {can(context, "invite_staff") ? (
          <Link
            href="/staff"
            className="inline-flex h-11 items-center text-base underline-offset-4 hover:underline"
          >
            {dictionary.nav.staff}
          </Link>
        ) : null}
      </div>
    );
  }

  if (host.area === "admin") return <PlatformConsole searchParams={searchParams} />;

  if (host.area === "reserved" || host.area === "unknown") notFound();

  if (host.area === "app") {
    const requestHost = (await headers()).get("host");
    const auth = await getAuthClaims();
    if (!auth) redirect("/login");
    const parishes = await listMyParishes(auth.id);
    redirect(destinationAfterLogin({ host: requestHost, next: null, parishes }));
  }

  const area = dictionary.areas[host.area];

  return (
    <div className="flex max-w-2xl flex-col gap-2">
      <h1 className="text-2xl font-semibold tracking-tight">{area.title}</h1>
      <p className="text-base leading-7">{area.intro}</p>
    </div>
  );
}
