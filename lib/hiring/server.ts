import "server-only";

import { randomUUID } from "node:crypto";

import {
  CV_MAX,
  CV_MAX_LABEL,
  CV_MIME,
  type CvType,
} from "@/lib/hiring/fields";
import {
  downloadStorageObject,
  listStorageFolder,
  removeStoragePaths,
  signUploadPath,
  uploadStorageObject,
} from "@/lib/supabase/admin";

export const CV_BUCKET = "hiring-cvs";
// Where the browser uploads a CV before the server checks and files it.
export const CV_INCOMING = "incoming";

// How a CV gets in, from the careers page and from the dashboard alike:
// 1. a one-time link the browser uploads the file to (up to 30 MB, past the
//    host's 4.5 MB request cap), 2. the server reads it back, checks what it
//    really is, and 3. files it under the campaign.

export async function startCvUpload() {
  const path = `${CV_INCOMING}/${randomUUID()}`;
  const url = await signUploadPath(CV_BUCKET, path);
  return url ? { path, url } : null;
}

export const CV_LOST = `The CV did not arrive, or it is over ${CV_MAX_LABEL}. Attach it again.`;
export const NOT_A_CV =
  "That file does not open as a PDF or Word document. Export the CV again and attach it.";

// Only our own incoming/<uuid> names count.
const UPLOADED = new RegExp(`^${CV_INCOMING}/[0-9a-f-]{36}$`);

export function isUploadedCv(path: unknown): path is string {
  return typeof path === "string" && UPLOADED.test(path);
}

export function readUploadedCv(path: string) {
  return downloadStorageObject(CV_BUCKET, path, CV_MAX);
}

// Filed as <campaign>/<uuid>.<type>; the uploaded copy goes. Null when
// storage refused it.
export async function fileCv(
  campaignId: string,
  bytes: Uint8Array,
  type: CvType,
  incoming: string | null,
) {
  const path = `${campaignId}/${randomUUID()}.${type}`;
  if (!(await uploadStorageObject(CV_BUCKET, path, bytes, CV_MIME[type])))
    return null;
  if (incoming) await removeStoragePaths(CV_BUCKET, [incoming]);
  return path;
}

// Uploads that never became an application (the page was closed) go after
// a day.
export async function sweepIncoming() {
  const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
  const stale = (await listStorageFolder(CV_BUCKET, CV_INCOMING, 100))
    .filter((file) => new Date(file.createdAt).getTime() < dayAgo)
    .map((file) => `${CV_INCOMING}/${file.name}`);
  await removeStoragePaths(CV_BUCKET, stale);
}

// What the file really is, from its first bytes, whatever its name says.
export function sniffCv(bytes: Uint8Array): CvType | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  // %PDF- may sit after a little junk: readers look in the first kilobyte.
  const head = Buffer.from(bytes.subarray(0, 1024)).toString("latin1");
  if (head.includes("%PDF-")) return "pdf";
  // Rich text saved with a .doc name opens in Word, so it counts as Word.
  if (head.startsWith("{\\rtf")) return "doc";
  if (starts(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return "doc";
  if (starts(0x50, 0x4b, 0x03, 0x04)) {
    // A Word file is a zip with word/document.xml in it. Zip keeps file names
    // as plain text, so a search over the bytes finds it.
    const text = Buffer.from(bytes).toString("latin1");
    return text.includes("word/document.xml") ? "docx" : null;
  }
  return null;
}

// A tidy file name for the dashboard: no paths, no odd characters.
export function cleanFileName(name: string, type: CvType) {
  const stem =
    name
      .split(/[\\/]/)
      .pop()!
      .replace(/\.[^.]*$/, "")
      .replace(/[^\p{L}\p{N} ._()-]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120) || "CV";
  return `${stem}.${type}`;
}

export function clientIp(req: Request) {
  return (
    req.headers.get("x-real-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}
