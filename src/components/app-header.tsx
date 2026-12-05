import Link from "next/link";

import { LanguageSwitcher } from "@/components/language-switcher";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/i18n/get-dictionary";
import type { Locale } from "@/i18n/locales";
import { signOut } from "@/lib/auth-actions";

const logoSrc = "https://catecheo.com/assets/catecheo-logo.svg";

export function AppHeader({
  locale,
  dictionary,
  signedIn,
}: {
  locale: Locale;
  dictionary: Dictionary;
  signedIn: boolean;
}) {
  return (
    <header className="theme-navy border-b">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <Link
          href="/"
          aria-label={dictionary.appName}
          className="inline-flex h-[3.25rem] w-[10.5rem] items-center overflow-hidden"
        >
          <img
            src={logoSrc}
            alt=""
            className="h-[3.25rem] w-[10.5rem] object-contain object-left"
          />
        </Link>
        <div className="flex flex-wrap items-center gap-3">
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
