import Link from "next/link";

import { LanguageSwitcher } from "@/components/language-switcher";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/i18n/get-dictionary";
import type { Locale } from "@/i18n/locales";
import { signOut } from "@/lib/auth-actions";

export function AppHeader({
  locale,
  dictionary,
  signedIn,
  staffHref,
  parishHref,
}: {
  locale: Locale;
  dictionary: Dictionary;
  signedIn: boolean;
  staffHref: string | null;
  parishHref: string | null;
}) {
  return (
    <header className="border-b">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link href="/" className="text-lg font-semibold">
          {dictionary.appName}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          {parishHref ? (
            <Link
              href={parishHref}
              className="inline-flex h-11 items-center text-base underline-offset-4 hover:underline"
            >
              {dictionary.nav.parish}
            </Link>
          ) : null}
          {staffHref ? (
            <Link
              href={staffHref}
              className="inline-flex h-11 items-center text-base underline-offset-4 hover:underline"
            >
              {dictionary.nav.staff}
            </Link>
          ) : null}
          <LanguageSwitcher locale={locale} language={dictionary.language} />
          {signedIn ? (
            <form action={signOut}>
              <Button type="submit" variant="outline">
                {dictionary.auth.signOut}
              </Button>
            </form>
          ) : null}
        </div>
      </div>
    </header>
  );
}
