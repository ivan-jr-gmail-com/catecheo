export type AppEnvironment = "local" | "preview" | "production";

export type HostArea =
  | "marketing"
  | "app"
  | "admin"
  | "parish"
  | "reserved"
  | "unknown";

export type HostContext = {
  environment: AppEnvironment;
  area: HostArea;
  /** Set for a parish hostname and for a reserved slug. */
  slug: string | null;
};

/**
 * Headers a browser must never be able to use as a parish identity (D-033).
 * `proxy.ts` deletes every incoming header with one of these prefixes.
 * The app reads the parish from the `host` header only.
 */
export const TENANT_HEADER_PREFIXES = [
  "x-catecheo-",
  "x-tenant-",
  "x-parish-",
] as const;

export function isTenantHeader(name: string): boolean {
  const lower = name.toLowerCase();
  return TENANT_HEADER_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

/** Slugs that are never a parish (D-017). `www`, `app`, and `admin` are areas, not 404s. */
const RESERVED_SLUGS = new Set([
  "api",
  "docs",
  "mail",
  "status",
  "st-bart",
  "local",
  "preview",
  "send",
]);

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function stripPort(host: string): string {
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    return end === -1 ? host : host.slice(0, end + 1);
  }
  return host.replace(/:\d+$/, "");
}

function fromLabel(environment: AppEnvironment, label: string): HostContext {
  if (label === "" || label.includes(".")) {
    return { environment, area: "unknown", slug: null };
  }
  if (label === "www") return { environment, area: "marketing", slug: null };
  if (label === "app") return { environment, area: "app", slug: null };
  if (label === "admin") return { environment, area: "admin", slug: null };
  if (!SLUG.test(label)) return { environment, area: "unknown", slug: null };
  if (RESERVED_SLUGS.has(label)) {
    return { environment, area: "reserved", slug: label };
  }
  return { environment, area: "parish", slug: label };
}

/**
 * Classify the request `host` header (D-033, D-062).
 * `localhost` is the local central app, so `npm run dev` matches `app.local.catecheo.com`.
 */
export function classifyHost(hostHeader: string | null | undefined): HostContext {
  const host = stripPort((hostHeader ?? "").trim().toLowerCase());

  if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") {
    return { environment: "local", area: "app", slug: null };
  }
  if (host === "catecheo.com" || host === "www.catecheo.com") {
    return { environment: "production", area: "marketing", slug: null };
  }

  const zones: { suffix: string; environment: AppEnvironment }[] = [
    { suffix: ".local.catecheo.com", environment: "local" },
    { suffix: ".preview.catecheo.com", environment: "preview" },
    { suffix: ".catecheo.com", environment: "production" },
  ];

  for (const zone of zones) {
    if (host.endsWith(zone.suffix)) {
      return fromLabel(zone.environment, host.slice(0, -zone.suffix.length));
    }
  }

  return { environment: "production", area: "unknown", slug: null };
}
