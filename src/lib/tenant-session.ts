import type { Sql, TransactionSql } from "postgres";

/** Values stored on the transaction by the tenant wrapper (design-tenant-isolation §4). */
export type TenantSession = {
  tenantId: string;
  userId: string | null;
  role: string;
};

async function assume(
  tx: TransactionSql,
  databaseRole: "app_tenant" | "app_public",
  session: TenantSession,
): Promise<void> {
  await tx.unsafe(`set local role ${databaseRole}`);
  await tx`
    select
      set_config('app.tenant_id', ${session.tenantId}, true),
      set_config('app.user_id', ${session.userId ?? ""}, true),
      set_config('app.role', ${session.role}, true)
  `;
}

export async function withTenant<T>(
  sql: Sql,
  session: TenantSession,
  fn: (tx: TransactionSql) => Promise<T>,
): Promise<T> {
  return sql.begin(async (tx) => {
    await assume(tx, "app_tenant", session);
    return fn(tx);
  });
}

/** Sets the verified user id for the narrow login lookups. Does not assume a table role. */
export async function withUser<T>(
  sql: Sql,
  userId: string,
  fn: (tx: TransactionSql) => Promise<T>,
): Promise<T> {
  return sql.begin(async (tx) => {
    await tx`select set_config('app.user_id', ${userId}, true)`;
    return fn(tx);
  });
}

export async function withPublicTenant<T>(
  sql: Sql,
  tenantId: string,
  fn: (tx: TransactionSql) => Promise<T>,
): Promise<T> {
  return sql.begin(async (tx) => {
    await assume(tx, "app_public", {
      tenantId,
      userId: null,
      role: "",
    });
    return fn(tx);
  });
}
