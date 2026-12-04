import "server-only";

import postgres, { type Sql, type TransactionSql } from "postgres";

import {
  withPublicTenant as withPublicTenantOn,
  withTenant as withTenantOn,
  withUser as withUserOn,
  type TenantSession,
} from "@/lib/tenant-session";

export type { TenantSession };

let runtime: Sql | undefined;
let privileged: Sql | undefined;

/** Runtime connection: catecheo_app, no table privileges of its own (D-034). */
export function getDatabase(): Sql {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  runtime ??= postgres(url, { prepare: false, max: 10 });
  return runtime;
}

/**
 * Owner connection for the few audited operations that happen before a parish
 * is known. Accepting an invitation is one of them (design-tenant-isolation §4).
 */
export function getPrivilegedDatabase(): Sql {
  const url = process.env.DATABASE_PRIVILEGED_URL;
  if (!url) {
    throw new Error("DATABASE_PRIVILEGED_URL is not set");
  }
  privileged ??= postgres(url, { prepare: false, max: 2 });
  return privileged;
}

export function withTenant<T>(
  session: TenantSession,
  fn: (tx: TransactionSql) => Promise<T>,
): Promise<T> {
  return withTenantOn(getDatabase(), session, fn);
}

export function withPublicTenant<T>(
  tenantId: string,
  fn: (tx: TransactionSql) => Promise<T>,
): Promise<T> {
  return withPublicTenantOn(getDatabase(), tenantId, fn);
}

export function withUser<T>(
  userId: string,
  fn: (tx: TransactionSql) => Promise<T>,
): Promise<T> {
  return withUserOn(getDatabase(), userId, fn);
}
