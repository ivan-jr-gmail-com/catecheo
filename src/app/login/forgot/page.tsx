import Link from "next/link";

import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDictionary } from "@/i18n/get-dictionary";
import { getLocale } from "@/i18n/get-locale";
import { requestPasswordReset } from "@/lib/auth-actions";

export const instant = false;

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const params = await searchParams;
  const dictionary = getDictionary(await getLocale());
  const { auth } = dictionary;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{auth.forgotTitle}</h1>
        <p className="text-base leading-7 text-muted-foreground">{auth.forgotBody}</p>
      </div>
      <form action={requestPasswordReset} className="flex flex-col gap-4">
        <Field
          label={auth.email}
          htmlFor="email"
          error={params.error === "1" ? auth.forgotFailed : undefined}
        >
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        {params.sent === "1" ? (
          <p className="text-base text-muted-foreground" role="status">
            {auth.forgotSent}
          </p>
        ) : null}
        <Button type="submit">{auth.forgotSubmit}</Button>
      </form>
      <Link href="/login" className="text-base underline-offset-4 hover:underline">
        {auth.backToSignIn}
      </Link>
    </div>
  );
}
