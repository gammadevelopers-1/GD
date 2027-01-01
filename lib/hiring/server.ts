import "server-only";

import type { CvType } from "@/lib/hiring/fields";

export const CV_BUCKET = "hiring-cvs";
// Where the browser uploads a CV before the server checks and files it.
export const CV_INCOMING = "incoming";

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
