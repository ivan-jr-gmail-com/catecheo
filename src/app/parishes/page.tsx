import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { getDictionary } from "@/i18n/get-dictionary";
import { getLocale } from "@/i18n/get-locale";
import { labeledOrigin } from "@/lib/auth-redirect";
import { getAuthClaims, listMyParishes } from "@/lib/auth-session";

export const instant = false;

export default async function ParishesPage() {
  const auth = await getAuthClaims();
  if (!auth) redirect("/login");

  const host = (await headers()).get("host");
  const parishes = await listMyParishes(auth.id);
  const dictionary = getDictionary(await getLocale());
  const { auth: copy } = dictionary;

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.parishesTitle}</h1>
        <p className="text-base leading-7 text-muted-foreground">
          {parishes.length === 0 ? copy.parishesEmpty : copy.parishesBody}
        </p>
      </div>
      {parishes.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {parishes.map((parish) => (
            <li key={parish.slug}>
              <a
                href={`${labeledOrigin(host, parish.slug)}/`}
                className="flex min-h-12 items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-base no-underline hover:bg-accent hover:no-underline"
              >
                <span className="font-medium">{parish.name}</span>
                <span className="text-muted-foreground">{copy.roles[parish.role]}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
