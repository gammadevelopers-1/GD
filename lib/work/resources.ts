// Resources on a task or a project: files and photos, links, keys.

import type { ChatFile } from "@/lib/chat/messages";

export const WORK_FILES_BUCKET = "app-work-files";
export const WORK_FILE_MAX = 50 * 1024 * 1024;
export const WORK_FILES_AT_ONCE = 20;

export type TaskFile = ChatFile & {
  id: string;
  addedBy: string | null;
  addedByName: string;
  createdAt: string;
};

export type TaskKey = {
  id: string;
  key: string;
  updatedAt: string;
  updatedBy: string | null;
};

export type ResourceHome = { kind: "task" | "project"; id: string };

const UUID = /^[0-9a-f-]{36}$/i;

// task/<task>/<account>/<uuid>-<name>, or project/<project>/...
export function isWorkFilePath(path: string) {
  const parts = path.split("/");
  return (
    parts.length === 4 &&
    (parts[0] === "task" || parts[0] === "project") &&
    UUID.test(parts[1]) &&
    UUID.test(parts[2]) &&
    /^[0-9a-f-]{36}-[\w.-]{1,80}$/i.test(parts[3])
  );
}

export function workFileUrl(
  file: { path: string; name: string },
  download = false,
) {
  if (file.path.startsWith("blob:")) return file.path;
  const query = new URLSearchParams({ path: file.path });
  if (download) query.set("name", file.name);
  return `/api/tasks/file?${query}`;
}

// Opens in the browser instead of downloading.
export function opensInBrowser(file: { name: string; type: string }) {
  return (
    file.type === "application/pdf" ||
    file.type.startsWith("video/") ||
    file.type.startsWith("audio/") ||
    file.type === "text/plain" ||
    /\.(pdf|txt)$/i.test(file.name)
  );
}

// Project logos: public pictures, shrunk to 256 px before they upload.
export const WORK_LOGOS_BUCKET = "app-work-logos";
export const WORK_LOGO_MAX = 2 * 1024 * 1024;

export function projectLogoUrl(path: unknown) {
  if (typeof path !== "string" || !path) return null;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${WORK_LOGOS_BUCKET}/${path}`;
}

// project/<project>/<uuid>.<ext>, for the project given (a checked uuid).
export function isProjectLogoPath(path: string, projectId: string) {
  return (
    UUID.test(projectId) &&
    new RegExp(
      `^project/${projectId}/[0-9a-f-]{36}\\.(png|jpe?g|webp|gif|avif)$`,
      "i",
    ).test(path)
  );
}

export type LinkKind =
  "video" | "doc" | "sheet" | "slides" | "design" | "code" | "link";

// Our own products show their own logo (public/brand).
export type LinkBrand = { logo: string; color: string };

const KUTSHOT: LinkBrand = {
  logo: "/brand/kutshot-mark.svg",
  color: "#FF2400",
};

const KNOWN: {
  test: RegExp;
  label: string;
  kind: LinkKind;
  brand?: LinkBrand;
}[] = [
  {
    test: /(^|\.)kutshot\.com$/,
    label: "Kutshot",
    kind: "video",
    brand: KUTSHOT,
  },
  { test: /(^|\.)supercut\.(ai|video|com)$/, label: "Supercut", kind: "video" },
  { test: /(^|\.)loom\.com$/, label: "Loom", kind: "video" },
  { test: /(^|\.)(youtube\.com|youtu\.be)$/, label: "YouTube", kind: "video" },
  { test: /(^|\.)vimeo\.com$/, label: "Vimeo", kind: "video" },
  { test: /(^|\.)(notion\.so|notion\.site)$/, label: "Notion", kind: "doc" },
  { test: /(^|\.)figma\.com$/, label: "Figma", kind: "design" },
  { test: /(^|\.)github\.com$/, label: "GitHub", kind: "code" },
  { test: /(^|\.)gitlab\.com$/, label: "GitLab", kind: "code" },
  { test: /(^|\.)vercel\.(com|app)$/, label: "Vercel", kind: "code" },
  { test: /(^|\.)supabase\.(com|co)$/, label: "Supabase", kind: "code" },
  { test: /(^|\.)(linear\.app)$/, label: "Linear", kind: "doc" },
  { test: /(^|\.)(atlassian\.net)$/, label: "Jira", kind: "doc" },
  { test: /(^|\.)(dropbox\.com)$/, label: "Dropbox", kind: "doc" },
  { test: /(^|\.)(miro\.com)$/, label: "Miro", kind: "design" },
  { test: /(^|\.)(canva\.com)$/, label: "Canva", kind: "design" },
  { test: /(^|\.)(excalidraw\.com)$/, label: "Excalidraw", kind: "design" },
];

export function describeLink(link: string): {
  label: string;
  kind: LinkKind;
  rest: string;
  brand?: LinkBrand;
} {
  let url: URL | null = null;
  try {
    url = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`);
  } catch {
    url = null;
  }
  if (!url) return { label: link, kind: "link", rest: "" };

  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  const rest = `${url.pathname === "/" ? "" : url.pathname}${url.search}`;

  if (host === "docs.google.com") {
    if (url.pathname.startsWith("/spreadsheets"))
      return { label: "Google Sheets", kind: "sheet", rest };
    if (url.pathname.startsWith("/presentation"))
      return { label: "Google Slides", kind: "slides", rest };
    if (url.pathname.startsWith("/forms"))
      return { label: "Google Forms", kind: "doc", rest };
    return { label: "Google Docs", kind: "doc", rest };
  }
  if (host === "drive.google.com")
    return { label: "Google Drive", kind: "doc", rest };

  const known = KNOWN.find((item) => item.test.test(host));
  if (known)
    return { label: known.label, kind: known.kind, rest, brand: known.brand };
  return { label: host, kind: "link", rest };
}

export function isVideoLink(link: string) {
  return describeLink(link).kind === "video";
}
