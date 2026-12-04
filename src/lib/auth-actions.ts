"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { appOrigin, destinationAfterLogin, safeNext } from "@/lib/auth-redirect";
import { listMyParishes } from "@/lib/auth-session";
import { createSupabaseServer } from "@/lib/supabase/server";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export async function signIn(formData: FormData) {
  const host = (await headers()).get("host");
  const next = safeNext(field(formData, "next"), host);
  const email = field(formData, "email").trim().toLowerCase();
  const password = field(formData, "password");

  const supabase = await createSupabaseServer();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    const params = new URLSearchParams({ error: "1" });
    if (next) params.set("next", next);
    redirect(`/login?${params.toString()}`);
  }

  const parishes = await listMyParishes(data.user.id);
  redirect(destinationAfterLogin({ host, next, parishes }));
}

export async function signOut() {
  const host = (await headers()).get("host");
  const supabase = await createSupabaseServer();
  await supabase.auth.signOut();
  redirect(`${appOrigin(host)}/login`);
}

export async function requestPasswordReset(formData: FormData) {
  const host = (await headers()).get("host");
  const email = field(formData, "email").trim().toLowerCase();
  const supabase = await createSupabaseServer();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${appOrigin(host)}/login/update-password`,
  });
  redirect(error ? "/login/forgot?error=1" : "/login/forgot?sent=1");
}

export async function updatePassword(formData: FormData) {
  const password = field(formData, "password");
  const code = field(formData, "code");
  const tokenHash = field(formData, "token_hash");
  const supabase = await createSupabaseServer();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) redirect("/login/update-password?error=1");
  } else if (tokenHash) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: "recovery",
    });
    if (error) redirect("/login/update-password?error=1");
  } else {
    redirect("/login/update-password?error=1");
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect("/login/update-password?error=1");
  redirect("/login?updated=1");
}
