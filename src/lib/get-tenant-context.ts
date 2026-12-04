import "server-only";

import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";

import { appOrigin, labeledOrigin } from "@/lib/auth-redirect";
import { getAuthClaims, loadMembership } from "@/lib/auth-session";
import { getHostContext } from "@/lib/get-host-context";
import { getLocale } from "@/i18n/get-locale";
import { lookupParish } from "@/lib/lookup-parish";
import { parishGate, type TenantContext } from "@/lib/tenant";

/**
 * Parish, user, and membership for this request (design-tenant-isolation §2).
 * Only valid on a parish hostname. A missing sign-in redirects to the central
 * app. Membership comes from the verified user id, not from a request header.
 */
export const getTenantContext = cache(async (): Promise<TenantContext> => {
  const host = await getHostContext();
  if (host.area !== "parish" || !host.slug) {
    throw new Error("getTenantContext() requires a parish hostname");
  }

  const parish = await lookupParish(host.slug);
  const gate = parishGate(parish);
  if (gate === "missing" || !parish) notFound();
  if (gate === "suspended") {
    return {
      tenant: parish,
      user: null,
      membership: null,
      groupIds: [],
      support: null,
    };
  }

  const requestHost = (await headers()).get("host");
  const auth = await getAuthClaims();
  if (!auth) {
    const next = `${labeledOrigin(requestHost, parish.slug)}/`;
    redirect(`${appOrigin(requestHost)}/login?next=${encodeURIComponent(next)}`);
  }

  const membership = await loadMembership(auth.id, parish.id);
  return {
    tenant: parish,
    user: {
      id: auth.id,
      email: auth.email,
      locale: await getLocale(),
    },
    membership: membership ? { id: membership.id, role: membership.role } : null,
    groupIds: membership?.role === "parish_admin" ? "ALL" : (membership?.groupIds ?? []),
    support: null,
  };
});
