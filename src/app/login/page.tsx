import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";

import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDictionary } from "@/i18n/get-dictionary";
import { getLocale } from "@/i18n/get-locale";
import { signIn } from "@/lib/auth-actions";
import { destinationAfterLogin, safeNext } from "@/lib/auth-redirect";
import { getAuthClaims, listMyParishes } from "@/lib/auth-session";

export const instant = false;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string; updated?: string }>;
}) {
  const params = await searchParams;
  const host = (await headers()).get("host");
  const next = safeNext(params.next ?? null, host);
  const auth = await getAuthClaims();
  if (auth) {
    const parishes = await listMyParishes(auth.id);
    redirect(destinationAfterLogin({ host, next, parishes }));
  }

  const dictionary = getDictionary(await getLocale());
  const { auth: copy } = dictionary;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.signIn}</h1>
        <p className="text-base leading-7 text-muted-foreground">{copy.signInBody}</p>
      </div>
      <form action={signIn} className="flex flex-col gap-4">
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <Field label={copy.email} htmlFor="email" error={params.error === "1" ? copy.invalid : undefined}>
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label={copy.password} htmlFor="password">
          <Input name="password" type="password" autoComplete="current-password" required />
        </Field>
        {params.updated === "1" ? (
          <p className="text-base text-muted-foreground" role="status">
            {copy.passwordUpdated}
          </p>
        ) : null}
        <Button type="submit">{copy.signIn}</Button>
      </form>
      <Link href="/login/forgot" className="text-base underline-offset-4 hover:underline">
        {copy.forgot}
      </Link>
    </div>
  );
}
