export const LOCALES = ["en", "es"] as const;

export type Locale = (typeof LOCALES)[number];

export const LOCALE_COOKIE = "catecheo_locale";

export function isLocale(value: string | null | undefined): value is Locale {
  return value === "en" || value === "es";
}

/**
 * The user's saved choice wins. Until a parish is in context, the visitor's
 * Accept-Language is the default (D-008). Parish language will sit between
 * those two once getTenantContext exists.
 */
export function resolveLocale(
  choice: string | null | undefined,
  acceptLanguage: string | null,
): Locale {
  if (isLocale(choice)) return choice;

  const ranked = (acceptLanguage ?? "")
    .split(",")
    .map((part) => {
      const [tagRaw, ...params] = part.trim().split(";");
      const tag = tagRaw?.trim().toLowerCase() ?? "";
      const qParam = params.find((param) => param.trim().startsWith("q="));
      const q = qParam ? Number(qParam.trim().slice(2)) : 1;
      return { tag, q: Number.isFinite(q) ? q : 0 };
    })
    .sort((a, b) => b.q - a.q);

  for (const { tag } of ranked) {
    const primary = tag.split("-")[0];
    if (primary === "es" || primary === "en") return primary;
  }

  return "en";
}
