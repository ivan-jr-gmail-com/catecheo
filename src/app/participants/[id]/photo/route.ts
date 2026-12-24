import { can } from "@/lib/authz";
import { withTenant } from "@/lib/db";
import { getHostContext } from "@/lib/get-host-context";
import { getTenantContext } from "@/lib/get-tenant-context";
import { photoContentType, photoPathMatches } from "@/lib/participant-photo";
import { downloadParticipantPhoto } from "@/lib/participant-photo-storage";
import { findParticipant } from "@/lib/participant-store";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const host = await getHostContext();
  if (host.area !== "parish") return new Response(null, { status: 404 });
  const ctx = await getTenantContext();
  if (!ctx.user || !ctx.membership || !can(ctx, "view_participants")) {
    return new Response(null, { status: 404 });
  }
  const { id } = await context.params;
  if (!UUID.test(id)) return new Response(null, { status: 404 });
  const person = await withTenant(
    { tenantId: ctx.tenant.id, userId: ctx.user.id, role: ctx.membership.role },
    (tx) => findParticipant(tx, id, ctx.groupIds),
  );
  if (!person?.photoPath || !photoPathMatches(person.photoPath, ctx.tenant.id, person.id)) {
    return new Response(null, { status: 404 });
  }
  const contentType = photoContentType(person.photoPath);
  const bytes = await downloadParticipantPhoto(person.photoPath);
  if (!contentType || !bytes) return new Response(null, { status: 404 });
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "private, max-age=60",
    },
  });
}
