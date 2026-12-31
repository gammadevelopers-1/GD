import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import type { CvType } from "@/lib/hiring/fields";

export const CV_BUCKET = "hiring-cvs";

// A form token is made when the role page is drawn and checked when the form
// comes back: a script that posts without opening the page has none, and a
// person cannot fill the form in under a few seconds.
const TOKEN_MIN_MS = 3_000;
const TOKEN_MAX_MS = 24 * 60 * 60 * 1000;

function tokenKey() {
  const secret = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!secret) return null;
  return createHash("sha256").update(`gd-hiring-form:${secret}`).digest();
}

function signature(campaignId: string, at: string, key: Buffer) {
  return createHmac("sha256", key)
    .update(`${campaignId}.${at}`)
    .digest("base64url");
}

export function formToken(campaignId: string) {
  const key = tokenKey();
  if (!key) return "";
  const at = Date.now().toString(36);
  return `${at}.${signature(campaignId, at, key)}`;
}

export function formTokenProblem(
  campaignId: string,
  token: unknown,
): "missing" | "fast" | "old" | null {
  const key = tokenKey();
  if (!key || typeof token !== "string") return "missing";
  const [at, given] = token.split(".");
  if (!at || !given || at.length > 12) return "missing";
  const expected = Buffer.from(signature(campaignId, at, key));
  const provided = Buffer.from(given);
  if (
    expected.length !== provided.length ||
    !timingSafeEqual(expected, provided)
  )
    return "missing";
  const age = Date.now() - parseInt(at, 36);
  if (!Number.isFinite(age) || age < TOKEN_MIN_MS) return "fast";
  if (age > TOKEN_MAX_MS) return "old";
  return null;
}

// What the file really is, from its first bytes, whatever its name says.
export function sniffCv(bytes: Uint8Array): CvType | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) return "pdf"; // %PDF-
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
