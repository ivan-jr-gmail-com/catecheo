import "server-only";

import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";

/** Creates a confirmed password user. Used when an invitation is accepted. */
export async function createAuthUser(input: {
  email: string;
  password: string;
}): Promise<{ id: string } | { error: "exists" | "password" | "failed" }> {
  await connection();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase admin is not configured");

  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
  });
  if (error || !data.user) {
    const code = error && "code" in error ? String(error.code) : "";
    const message = error?.message.toLowerCase() ?? "";
    if (code === "email_exists" || message.includes("already")) return { error: "exists" };
    if (message.includes("password")) return { error: "password" };
    return { error: "failed" };
  }
  return { id: data.user.id };
}
