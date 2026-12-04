import "server-only";

import en from "@/i18n/dictionaries/en.json";
import es from "@/i18n/dictionaries/es.json";
import type { Locale } from "@/i18n/locales";

const dictionaries = { en, es };

export type Dictionary = (typeof dictionaries)[Locale];

export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}
