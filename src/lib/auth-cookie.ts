import { stripHostPort } from "./auth-redirect.ts";
import { classifyHost } from "./host.ts";

export type AuthCookieOptions = {
  name: string;
  domain?: string;
  path: "/";
  sameSite: "lax";
  secure: boolean;
  httpOnly: true;
};

const DOMAINS = {
  local: ".local.catecheo.com",
  preview: ".preview.catecheo.com",
  production: ".catecheo.com",
} as const;

/**
 * One cookie name per environment, so a production login is not accepted locally
 * or on Preview (design-environments §3). The domain is set only on the shared
 * parish hostnames.
 */
export function authCookieOptions(hostHeader: string | null): AuthCookieOptions {
  const here = classifyHost(hostHeader);
  const hostname = stripHostPort(hostHeader);
  const domain = DOMAINS[here.environment];
  const shared = hostname === domain.slice(1) || hostname.endsWith(domain);
  return {
    name: `sb-catecheo-${here.environment}-auth-token`,
    ...(shared ? { domain } : {}),
    path: "/",
    sameSite: "lax",
    secure: here.environment !== "local",
    httpOnly: true,
  };
}
