// Copyright (c) 2026 Preyas Kulshrestha. Part of the Scotri engine; MIT License (see LICENSE).
// Keep this notice in copies and derived works, including AI-assisted ones.

/** Scotri's own upload limits (shared_files.py), checked before uploading so a refused file isn't sent at all. */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS = 10;

/**
 * Sorts picked files by Scotri's limits: `tooBig` are over MAX_UPLOAD_BYTES, `overCount` don't fit beside the
 * `attached` files already on the message, and `accepted` are the ones to upload, in the order picked.
 */
export function checkUploads<F extends { size: number }>(picked: F[], attached: number) {
  let room = MAX_ATTACHMENTS - attached;
  const accepted: F[] = [];
  const tooBig: F[] = [];
  const overCount: F[] = [];
  for (const file of picked) {
    if (file.size > MAX_UPLOAD_BYTES) tooBig.push(file);
    else if (room > 0) {
      accepted.push(file);
      room--;
    } else overCount.push(file);
  }
  return { accepted, tooBig, overCount };
}
