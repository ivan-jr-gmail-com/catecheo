import { can } from "@/lib/authz";
import { withTenant } from "@/lib/db";
import { getHostContext } from "@/lib/get-host-context";
import { getTenantContext } from "@/lib/get-tenant-context";
import { documentPathMatches } from "@/lib/participant-document";
import { listDocuments } from "@/lib/participant-document-store";
import { downloadParticipantPhoto } from "@/lib/participant-photo-storage";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; documentId: string }> },
) {
  const host = await getHostContext();
  if (host.area !== "parish") return new Response(null, { status: 404 });
  const ctx = await getTenantContext();
  if (!ctx.user || !ctx.membership || !can(ctx, "edit_records")) {
    return new Response(null, { status: 404 });
  }
  const { id, documentId } = await context.params;
  if (!UUID.test(id) || !UUID.test(documentId)) return new Response(null, { status: 404 });
  const document = await withTenant(
    { tenantId: ctx.tenant.id, userId: ctx.user.id, role: ctx.membership.role },
    async (tx) => {
      const rows = await listDocuments(tx, id, ctx.groupIds);
      return rows.find((row) => row.id === documentId) ?? null;
    },
  );
  if (!document || !documentPathMatches(document.storagePath, ctx.tenant.id, id, document.id)) {
    return new Response(null, { status: 404 });
  }
  const bytes = await downloadParticipantPhoto(document.storagePath);
  if (!bytes) return new Response(null, { status: 404 });
  const safeName = document.fileName.replace(/["\\\r\n]/g, "");
  const asciiName = safeName.replace(/[^\x20-\x7e]/g, "_") || "document";
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": document.contentType,
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
