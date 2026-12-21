import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Inter } from "next/font/google";
import { connection } from "next/server";

import { AppHeader } from "@/components/app-header";
import { AppSidebar } from "@/components/app-sidebar";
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

export const viewport: Viewport = {
  themeColor: "#071a33",
};

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "600"],
  display: "swap",
});

const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["500", "600"],
  style: ["normal", "italic"],
  display: "swap",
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

  const sidebarLinks = [
    ...(links.people ? [{ href: links.people, label: dictionary.nav.people }] : []),
    ...(links.parish ? [{ href: links.parish, label: dictionary.nav.parish }] : []),
    ...(links.staff ? [{ href: links.staff, label: dictionary.nav.staff }] : []),
  ];

  return (
    <html lang={locale} className={`${inter.variable} ${cormorant.variable} h-full`}>
      <body className="flex min-h-full flex-col font-sans text-base antialiased">
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-ivory focus:px-4 focus:py-2 focus:text-navy focus:outline-2 focus:outline-offset-2 focus:outline-gold"
        >
          {dictionary.skipToContent}
        </a>
        <div className="flex min-h-full flex-1 flex-col">
          <AppHeader locale={locale} dictionary={dictionary} signedIn={signedIn} />
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            <AppSidebar links={sidebarLinks} />
            <main id="content" className="min-w-0 flex-1 bg-ivory text-navy">
              <div className="mx-auto flex w-full max-w-5xl flex-col px-4 py-6 md:px-6">
                {children}
              </div>
            </main>
          </div>
        </div>
      </body>
    </html>
  );
}

/** Parish setup links for a parish admin. Missing parishes stay a 404 from the page, not the shell. */
async function parishLinks(): Promise<{
  staff: string | null;
  parish: string | null;
  people: string | null;
}> {
  const empty = { staff: null, parish: null, people: null };
  const host = await getHostContext();
  if (host.area !== "parish" || !host.slug) return empty;
  const parish = await lookupParish(host.slug);
  if (!parish) return empty;
  const auth = await getAuthClaims();
  if (!auth) return empty;
  const membership = await loadMembership(auth.id, parish.id);
  if (!membership) return empty;
  const ctx: TenantContext = {
    tenant: parish,
    user: { id: auth.id, email: auth.email, locale: "en" },
    membership: { id: membership.id, role: membership.role },
    groupIds: membership.role === "parish_admin" ? "ALL" : membership.groupIds,
    support: null,
  };
  return {
    staff: can(ctx, "manage_parish") ? "/staff" : null,
    parish: can(ctx, "manage_parish") ? "/settings" : null,
    people: can(ctx, "view_participants") ? "/participants" : null,
  };
}
