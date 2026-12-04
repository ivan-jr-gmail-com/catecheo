import { classifyHost, type AppEnvironment } from "./host.ts";

export type ParishChoice = {
  slug: string;
  name: string;
  role: string;
};

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function stripHostPort(hostHeader: string | null | undefined): string {
  const host = (hostHeader ?? "").trim().toLowerCase();
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    return end === -1 ? host : host.slice(0, end + 1);
  }
  return host.replace(/:\d+$/, "");
}

export function portOf(hostHeader: string | null | undefined): string {
  const host = (hostHeader ?? "").trim().toLowerCase();
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    if (end === -1) return "";
    const rest = host.slice(end + 1);
    return rest.startsWith(":") ? rest.slice(1) : "";
  }
  const match = host.match(/:(\d+)$/);
  return match?.[1] ?? "";
}

function zone(environment: AppEnvironment): string {
  if (environment === "local") return "local.catecheo.com";
  if (environment === "preview") return "preview.catecheo.com";
  return "catecheo.com";
}

/** Origin for a label in the same environment as this request, including the local port. */
export function labeledOrigin(hostHeader: string | null, label: string): string {
  const here = classifyHost(hostHeader);
  const proto = here.environment === "local" ? "http" : "https";
  const port = here.environment === "local" ? portOf(hostHeader) : "";
  return `${proto}://${label}.${zone(here.environment)}${port ? `:${port}` : ""}`;
}

export function appOrigin(hostHeader: string | null): string {
  return labeledOrigin(hostHeader, "app");
}

/**
 * Loopback is the central app, but the shared login cookie can only be set on
 * `*.local.catecheo.com`. Send those requests to the app hostname.
 */
export function loopbackAppOrigin(hostHeader: string | null): string | null {
  if (!LOOPBACK.has(stripHostPort(hostHeader))) return null;
  const port = portOf(hostHeader);
  return `http://app.local.catecheo.com${port ? `:${port}` : ""}`;
}

/**
 * A server action on a labeled local host can be followed by a request whose
 * host is loopback. Keep the page host from Origin or Referer instead of
 * sending that request to the app host.
 */
export function loopbackForwardHost(
  hostHeader: string | null,
  referer: string | null,
  origin: string | null,
): string | null {
  if (!loopbackAppOrigin(hostHeader)) return null;
  for (const value of [origin, referer]) {
    if (!value) continue;
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      continue;
    }
    if (url.username || url.password) continue;
    if (url.protocol !== "http:" && url.protocol !== "https:") continue;
    if (LOOPBACK.has(stripHostPort(url.host))) continue;
    const target = classifyHost(url.host);
    if (target.environment !== "local") continue;
    if (target.area === "unknown" || target.area === "reserved") continue;
    return url.host;
  }
  return null;
}

/** A next URL is kept only when it stays on a real host in this environment. */
export function safeNext(next: string | null, hostHeader: string | null): string | null {
  if (!next) return null;
  let url: URL;
  try {
    url = new URL(next);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const here = classifyHost(hostHeader);
  const target = classifyHost(url.host);
  if (target.environment !== here.environment) return null;
  if (target.area !== "parish" && target.area !== "app" && target.area !== "admin") {
    return null;
  }
  return url.toString();
}

/**
 * After a successful sign-in: the requested page, otherwise the only parish,
 * otherwise the picker.
 */
export function destinationAfterLogin(input: {
  host: string | null;
  next: string | null;
  parishes: { slug: string }[];
}): string {
  const next = safeNext(input.next, input.host);
  if (next) return next;
  if (input.parishes.length === 1) {
    return `${labeledOrigin(input.host, input.parishes[0].slug)}/`;
  }
  return "/parishes";
}
