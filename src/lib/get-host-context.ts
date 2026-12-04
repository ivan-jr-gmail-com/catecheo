import "server-only";

import { headers } from "next/headers";
import { cache } from "react";

import { loopbackAppOrigin } from "@/lib/auth-redirect";
import { classifyHost, type HostContext } from "@/lib/host";

export const getHostContext = cache(async (): Promise<HostContext> => {
  const headerStore = await headers();
  const host = headerStore.get("host");
  // proxy.ts sets this only for a loopback follow-up of a labeled local page.
  const forwarded = loopbackAppOrigin(host)
    ? headerStore.get("x-forwarded-host")?.split(",")[0]?.trim()
    : null;
  return classifyHost(forwarded || host);
});
