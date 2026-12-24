import "server-only";

import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";

import { PHOTO_BUCKET, type PhotoKind } from "@/lib/participant-photo";

async function storageAdmin() {
  await connection();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase admin is not configured");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function uploadParticipantPhoto(
  path: string,
  bytes: Uint8Array,
  kind: PhotoKind,
): Promise<boolean> {
  const admin = await storageAdmin();
  const { error } = await admin.storage.from(PHOTO_BUCKET).upload(path, bytes, {
    contentType: kind.contentType,
    upsert: true,
  });
  return !error;
}

export async function downloadParticipantPhoto(path: string): Promise<Uint8Array | null> {
  const admin = await storageAdmin();
  const { data, error } = await admin.storage.from(PHOTO_BUCKET).download(path);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}

export async function removeParticipantPhoto(path: string): Promise<void> {
  const admin = await storageAdmin();
  await admin.storage.from(PHOTO_BUCKET).remove([path]);
}

export async function uploadParticipantFile(
  path: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<boolean> {
  const admin = await storageAdmin();
  const { error } = await admin.storage.from(PHOTO_BUCKET).upload(path, bytes, {
    contentType,
    upsert: false,
  });
  return !error;
}
