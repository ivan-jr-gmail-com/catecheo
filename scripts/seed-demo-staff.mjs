import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import postgres from "postgres";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const email = "demo-admin@catecheo.test";

loadEnv(join(root, ".env.local"));

const api = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const databaseUrl = process.env.DATABASE_MIGRATION_URL;
if (!api || !serviceKey || !databaseUrl) {
  console.error("Supabase URL, service role key, and DATABASE_MIGRATION_URL are required.");
  process.exit(1);
}

const password = ensurePassword(join(root, ".env.local"));
const userId = await ensureUser(api, serviceKey, email, password);

const sql = postgres(databaseUrl, { prepare: false, max: 1 });
try {
  await sql`
    insert into public.profiles (id, email, first_name, last_name, locale)
    values (${userId}, ${email}, 'Demo', 'Admin', 'en')
    on conflict (id) do update
      set email = excluded.email
  `;
  const added = await sql`
    insert into tenant.memberships (tenant_id, user_id, role, status)
    select id, ${userId}::uuid, 'parish_admin', 'active'
    from public.tenants
    where slug in ('demo-a', 'demo-b')
    on conflict (tenant_id, user_id) do nothing
    returning tenant_id
  `;
  await sql`
    insert into public.platform_admins (user_id)
    values (${userId}::uuid)
    on conflict (user_id) do nothing
  `;
  console.log(`demo staff ${email}`);
  console.log(`password ${password}`);
  console.log(`memberships inserted ${added.length}`);
  console.log("platform admin ensured");
} finally {
  await sql.end();
}

function loadEnv(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const eq = trimmed.indexOf("=");
    const key = trimmed.slice(0, eq);
    if (!process.env[key]) process.env[key] = trimmed.slice(eq + 1);
  }
}

function ensurePassword(path) {
  if (process.env.LOCAL_DEMO_PASSWORD) return process.env.LOCAL_DEMO_PASSWORD;
  const password = randomBytes(18).toString("base64url");
  const text = existsSync(path) ? readFileSync(path, "utf8") : "";
  const next = `${text.endsWith("\n") || text.length === 0 ? text : `${text}\n`}LOCAL_DEMO_PASSWORD=${password}\n`;
  writeFileSync(path, next);
  return password;
}

async function ensureUser(apiUrl, key, userEmail, password) {
  const headers = {
    apikey: key,
    authorization: `Bearer ${key}`,
    "content-type": "application/json",
  };
  const created = await fetch(`${apiUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email: userEmail, password, email_confirm: true }),
  });
  if (created.ok) {
    const body = await created.json();
    return body.id;
  }
  const listed = await fetch(`${apiUrl}/auth/v1/admin/users?page=1&per_page=200`, { headers });
  if (!listed.ok) {
    throw new Error(`Could not list auth users (${listed.status})`);
  }
  const body = await listed.json();
  const existing = (body.users ?? []).find((user) => user.email === userEmail);
  if (!existing) {
    const detail = await created.text();
    throw new Error(`Could not create ${userEmail} (${created.status}): ${detail}`);
  }
  const updated = await fetch(`${apiUrl}/auth/v1/admin/users/${existing.id}`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ password, email_confirm: true }),
  });
  if (!updated.ok) {
    throw new Error(`Could not update the demo password (${updated.status})`);
  }
  return existing.id;
}
