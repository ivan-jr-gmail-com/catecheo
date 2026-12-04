import Link from "next/link";

import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDictionary } from "@/i18n/get-dictionary";
import { getLocale } from "@/i18n/get-locale";
import { updatePassword } from "@/lib/auth-actions";

export const instant = false;

export default async function UpdatePasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; token_hash?: string; error?: string }>;
}) {
  const params = await searchParams;
  const dictionary = getDictionary(await getLocale());
  const { auth } = dictionary;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{auth.updateTitle}</h1>
        <p className="text-base leading-7 text-muted-foreground">{auth.updateBody}</p>
      </div>
      <form action={updatePassword} className="flex flex-col gap-4">
        {params.code ? <input type="hidden" name="code" value={params.code} /> : null}
        {params.token_hash ? (
          <input type="hidden" name="token_hash" value={params.token_hash} />
        ) : null}
        <Field
          label={auth.newPassword}
          htmlFor="password"
          error={params.error === "1" ? auth.updateFailed : undefined}
        >
          <Input
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
          />
        </Field>
        <Button type="submit">{auth.updatePassword}</Button>
      </form>
      <Link href="/login/forgot" className="text-base underline-offset-4 hover:underline">
        {auth.forgot}
      </Link>
    </div>
  );
}
