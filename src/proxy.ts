import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { authCookieOptions } from "@/lib/auth-cookie";
import { loopbackAppOrigin, loopbackForwardHost } from "@/lib/auth-redirect";
import { isTenantHeader } from "@/lib/host";

/**
 * Runs before the page (D-033, D-023).
 * Deletes any tenant header the browser sent, sends loopback to the shared
 * local app host, and refreshes the Supabase session cookie.
 * Pages still verify the person with getClaims(); this file does not decide access.
 */
export async function proxy(request: NextRequest) {
  const incomingHost = request.headers.get("host");
  const loopback = loopbackAppOrigin(incomingHost);
  const forwardedHost = loopbackForwardHost(
    incomingHost,
    request.headers.get("referer"),
    request.headers.get("origin"),
  );
  if (loopback && !forwardedHost) {
    const target = new URL(request.nextUrl.pathname + request.nextUrl.search, loopback);
    return NextResponse.redirect(target);
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete("x-forwarded-host");
  if (forwardedHost) {
    requestHeaders.set("host", forwardedHost);
    requestHeaders.set("x-forwarded-host", forwardedHost);
  }
  const host = forwardedHost ?? incomingHost;
  for (const name of requestHeaders.keys()) {
    if (isTenantHeader(name)) requestHeaders.delete(name);
  }

  let response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookieOptions: authCookieOptions(host),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, cacheHeaders) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        requestHeaders.set(
          "cookie",
          request.cookies
            .getAll()
            .map((cookie) => `${cookie.name}=${cookie.value}`)
            .join("; "),
        );
        response = NextResponse.next({
          request: { headers: requestHeaders },
        });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        for (const [name, value] of Object.entries(cacheHeaders)) {
          response.headers.set(name, value);
        }
      },
    },
  });

  try {
    await supabase.auth.getClaims();
  } catch {
    // Auth could not be reached. The page checks the session again and fails closed.
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
