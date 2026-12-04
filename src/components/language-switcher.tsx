import { setLocale } from "@/i18n/actions";
import type { Dictionary } from "@/i18n/get-dictionary";
import type { Locale } from "@/i18n/locales";

import { Button } from "@/components/ui/button";

export function LanguageSwitcher({
  locale,
  language,
}: {
  locale: Locale;
  language: Dictionary["language"];
}) {
  return (
    <form action={setLocale} className="flex flex-wrap gap-2">
      <span className="sr-only">{language.label}</span>
      <Button
        type="submit"
        name="locale"
        value="en"
        variant={locale === "en" ? "default" : "outline"}
        aria-pressed={locale === "en"}
      >
        {language.english}
      </Button>
      <Button
        type="submit"
        name="locale"
        value="es"
        variant={locale === "es" ? "default" : "outline"}
        aria-pressed={locale === "es"}
      >
        {language.spanish}
      </Button>
    </form>
  );
}
