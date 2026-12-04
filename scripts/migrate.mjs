import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import postgres from "postgres";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

loadEnvFile(join(root, ".env.local"));

const migrationUrl = process.env.DATABASE_MIGRATION_URL;
if (!migrationUrl) {
  console.error("DATABASE_MIGRATION_URL is not set.");
  process.exit(1);
}

const sql = postgres(connectionUrl(migrationUrl), {
  prepare: false,
  max: 1,
  ...sslOption(migrationUrl),
  onnotice(notice) {
    if (notice.code === "25P01" || notice.code === "42P06" || notice.code === "42P07") {
      return;
    }
    console.log(notice.message);
  },
});

try {
  await sql.unsafe(`
    create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (
      version text primary key,
      statements text[],
      name text
    )
  `);

  const appliedRows = await sql`
    select version from supabase_migrations.schema_migrations
  `;
  const applied = new Set(appliedRows.map((row) => row.version));

  const directory = join(root, "supabase", "migrations");
  const files = readdirSync(directory)
    .filter((name) => name.endsWith(".sql"))
    .sort();

  for (const name of files) {
    const version = name.split("_")[0];
    if (applied.has(version)) {
      console.log(`already applied ${name}`);
      continue;
    }
    const body = readFileSync(join(directory, name), "utf8");
    await sql.unsafe(body);
    await recordVersion(version, name.replace(/^\d+_/, "").replace(/\.sql$/, ""));
    console.log(`applied ${name}`);
  }

  const host = new URL(migrationUrl).hostname;
  if (isLocalHost(host)) {
    await ensureLocalAppPassword();
    const seed = readFileSync(join(root, "supabase", "seed.sql"), "utf8");
    await sql.unsafe(seed);
    console.log("seeded demo-a and demo-b");
  } else {
    await setHostedAppPassword();
  }
} finally {
  await sql.end();
}

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  const text = readFileSync(path, "utf8");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq);
    if (!process.env[key]) process.env[key] = trimmed.slice(eq + 1);
  }
}

function isLocalHost(hostname) {
  return (
    hostname === "zimablade" ||
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1"
  );
}

/** D-077: libpq's sslmode=require encrypts without verifying Supabase's CA. */
function connectionUrl(url) {
  const parsed = new URL(url);
  parsed.searchParams.delete("sslmode");
  return parsed.toString();
}

function sslOption(url) {
  const mode = new URL(url).searchParams.get("sslmode");
  if (!mode || mode === "disable") return {};
  if (mode === "verify-full") return { ssl: "verify-full" };
  return { ssl: { rejectUnauthorized: false } };
}

async function recordVersion(version, name) {
  const columns = await sql`
    select column_name
    from information_schema.columns
    where table_schema = 'supabase_migrations'
      and table_name = 'schema_migrations'
  `;
  const names = new Set(columns.map((column) => column.column_name));
  if (names.has("statements") && names.has("name")) {
    await sql`
      insert into supabase_migrations.schema_migrations (version, statements, name)
      values (${version}, ${[]}, ${name})
    `;
    return;
  }
  if (names.has("name")) {
    await sql`
      insert into supabase_migrations.schema_migrations (version, name)
      values (${version}, ${name})
    `;
    return;
  }
  await sql`
    insert into supabase_migrations.schema_migrations (version)
    values (${version})
  `;
}

async function setHostedAppPassword() {
  const password = process.env.CATECHEO_APP_PASSWORD ?? "";
  if (!password) {
    console.log("hosted catecheo_app password was left unchanged");
    return;
  }
  if (password.length < 8 || /[\u0000-\u001f\u007f]/.test(password)) {
    throw new Error("CATECHEO_APP_PASSWORD must be at least 8 characters and contain no control characters.");
  }
  const literal = password.replaceAll("'", "''");
  await sql.unsafe(`alter role catecheo_app password '${literal}'`);
  console.log("set the hosted catecheo_app password");
}

async function ensureLocalAppPassword() {
  const current = process.env.DATABASE_URL;
  const envPath = join(root, ".env.local");
  let username = "";
  let password = "";
  if (current) {
    const parsed = new URL(current);
    username = decodeURIComponent(parsed.username);
    password = decodeURIComponent(parsed.password);
  }

  if (username !== "catecheo_app") {
    password = randomBytes(24).toString("base64url");
    if (existsSync(envPath) && current) {
      const nextUrl = new URL(current);
      nextUrl.username = "catecheo_app";
      nextUrl.password = password;
      const text = readFileSync(envPath, "utf8");
      const replaced = text.replace(
        /^DATABASE_URL=.*$/m,
        `DATABASE_URL=${nextUrl.toString()}`,
      );
      writeFileSync(envPath, replaced.endsWith("\n") ? replaced : `${replaced}\n`);
    }
  }

  if (!password) return;
  const literal = password.replaceAll("'", "''");
  await sql.unsafe(`alter role catecheo_app password '${literal}'`);
  console.log("set the local catecheo_app password");
}
