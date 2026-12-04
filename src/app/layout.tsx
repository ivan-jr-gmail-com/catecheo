import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { connection } from "next/server";

import { AppHeader } from "@/components/app-header";
import { getDictionary } from "@/i18n/get-dictionary";
import { getLocale } from "@/i18n/get-locale";
import { getAuthClaims, loadMembership } from "@/lib/auth-session";
import { can } from "@/lib/authz";
import { getHostContext } from "@/lib/get-host-context";
import { lookupParish } from "@/lib/lookup-parish";
import type { TenantContext } from "@/lib/tenant";

import "./globals.css";

// The shell reads the language cookie, so it cannot be a static prerender.
export const instant = false;

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const host = await getHostContext();
  const dictionary = getDictionary(await getLocale());
  const area =
    host.area === "admin" || host.area === "marketing" || host.area === "app"
      ? dictionary.areas[host.area]
      : null;
  return {
    title: area?.title ?? dictionary.appName,
    description: area?.intro ?? dictionary.home.intro,
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Supabase reads the clock while opening a session. That has to wait for the request.
  await connection();
  const locale = await getLocale();
  const dictionary = getDictionary(locale);
  const signedIn = (await getAuthClaims()) !== null;
  const links = await parishLinks();

  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-background text-base text-foreground">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2"
        >
          {dictionary.skipToContent}
        </a>
        <AppHeader
          locale={locale}
          dictionary={dictionary}
          signedIn={signedIn}
          staffHref={links.staff}
          parishHref={links.parish}
        />
        <main
          id="content"
          className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-6"
        >
          {children}
        </main>
      </body>
    </html>
  );
}

/** Parish setup links for a parish admin. Missing parishes stay a 404 from the page, not the shell. */
async function parishLinks(): Promise<{ staff: string | null; parish: string | null }> {
  const host = await getHostContext();
  if (host.area !== "parish" || !host.slug) return { staff: null, parish: null };
  const parish = await lookupParish(host.slug);
  if (!parish) return { staff: null, parish: null };
  const auth = await getAuthClaims();
  if (!auth) return { staff: null, parish: null };
  const membership = await loadMembership(auth.id, parish.id);
  if (!membership) return { staff: null, parish: null };
  const ctx: TenantContext = {
    tenant: parish,
    user: { id: auth.id, email: auth.email, locale: "en" },
    membership: { id: membership.id, role: membership.role },
    groupIds: membership.role === "parish_admin" ? "ALL" : membership.groupIds,
    support: null,
  };
  if (!can(ctx, "manage_parish")) return { staff: null, parish: null };
  return { staff: "/staff", parish: "/settings" };
}
