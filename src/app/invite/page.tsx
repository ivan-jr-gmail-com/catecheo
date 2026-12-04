import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

import { Field } from "@/components/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDictionary } from "@/i18n/get-dictionary";
import { getLocale } from "@/i18n/get-locale";
import { appOrigin } from "@/lib/auth-redirect";
import { getAuthClaims } from "@/lib/auth-session";
import { getPrivilegedDatabase } from "@/lib/db";
import { getHostContext } from "@/lib/get-host-context";
import { acceptCurrentInvitation, acceptNewInvitation } from "@/lib/invitation-actions";
import { fillTemplate, hashInvitationToken, normalizeInviteEmail } from "@/lib/invitation";
import { findInvitation, profileExists } from "@/lib/invitation-store";

export const instant = false;

export default async function InvitePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const params = await searchParams;
  const requestHost = (await headers()).get("host");
  const host = await getHostContext();
  if (host.area === "unknown" || host.area === "reserved") notFound();
  if (host.area !== "app") {
    const token = params.token ? `?token=${encodeURIComponent(params.token)}` : "";
    redirect(`${appOrigin(requestHost)}/invite${token}`);
  }

  const dictionary = getDictionary(await getLocale());
  const copy = dictionary.invite;
  const token = params.token ?? "";
  const tokenHash = hashInvitationToken(token);
  const invitation = tokenHash
    ? await findInvitation(getPrivilegedDatabase(), tokenHash)
    : { state: "closed" as const };

  if (invitation.state === "suspended") {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{dictionary.suspended.title}</h1>
        <p className="text-base leading-7">{dictionary.suspended.body}</p>
      </div>
    );
  }

  if (invitation.state !== "open") {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.invalidTitle}</h1>
        <p className="text-base leading-7">{copy.invalidBody}</p>
      </div>
    );
  }

  const auth = await getAuthClaims();
  const signedInEmail = auth ? normalizeInviteEmail(auth.email) : null;
  const hasAccount =
    !auth &&
    (params.error === "signin" ||
      (await profileExists(getPrivilegedDatabase(), invitation.email)));
  const role = dictionary.auth.roles[invitation.role];
  const acceptUrl = `${appOrigin(requestHost)}/invite?token=${encodeURIComponent(token)}`;
  const error =
    params.error === "password"
      ? copy.passwordHint
      : params.error === "member"
        ? copy.alreadyMember
        : params.error === "1"
          ? copy.failed
          : null;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-base leading-7 text-muted-foreground">
          {fillTemplate(copy.body, { parish: invitation.parishName, role })}
        </p>
      </div>
      {error ? (
        <p className="text-base text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {auth && signedInEmail !== invitation.email ? (
        <p className="text-base leading-7">
          {fillTemplate(copy.wrongAccount, { email: auth.email || invitation.email })}
        </p>
      ) : null}
      {auth && signedInEmail === invitation.email ? (
        <form action={acceptCurrentInvitation} className="flex flex-col gap-4">
          <input type="hidden" name="token" value={token} />
          <Button type="submit">{copy.accept}</Button>
        </form>
      ) : null}
      {hasAccount ? (
        <div className="flex flex-col gap-4">
          <p className="text-base leading-7">
            {fillTemplate(copy.signInToAccept, { email: invitation.email })}
          </p>
          <Button asChild>
            <Link href={`/login?next=${encodeURIComponent(acceptUrl)}`}>{copy.signIn}</Link>
          </Button>
        </div>
      ) : null}
      {!auth && !hasAccount ? (
        <form action={acceptNewInvitation} className="flex flex-col gap-4">
          <input type="hidden" name="token" value={token} />
          <Field label={copy.firstName} htmlFor="first_name">
            <Input name="first_name" autoComplete="given-name" required />
          </Field>
          <Field label={copy.lastName} htmlFor="last_name">
            <Input name="last_name" autoComplete="family-name" required />
          </Field>
          <Field label={dictionary.auth.password} htmlFor="password" hint={copy.passwordHint}>
            <Input
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
            />
          </Field>
          <Button type="submit">{copy.create}</Button>
        </form>
      ) : null}
    </div>
  );
}
