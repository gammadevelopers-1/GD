// Resources on a task or a project: files and photos, links, keys.

import { fileKind, fileUrl, type ChatFile } from "@/lib/chat/messages";
import { companyFileUrl, companyFolder } from "@/lib/company/files";
import { linkList } from "@/lib/work/tasks";

export const WORK_FILES_BUCKET = "app-work-files";
export const WORK_FILES_AT_ONCE = 20;

export type TaskFile = ChatFile & {
  id: string;
  addedBy: string | null;
  addedByName: string;
  addedByPhoto?: string | null;
  createdAt: string;
  // Sent in the chat. It goes away with its message.
  fromChat?: boolean;
};

export type TaskKey = {
  id: string;
  key: string;
  updatedAt: string;
  updatedBy: string | null;
};

// onboarding: the Onboarding page of a project.
export type ResourceHome = {
  kind: "task" | "project" | "onboarding" | "portfolio";
  id: string;
};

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

// A file from the chat is in the chat's own folder.
export function resourceUrl(file: ChatFile, download = false) {
  return "fromChat" in file && file.fromChat
    ? fileUrl(file, download)
    : companyFolder(file.path)
      ? companyFileUrl(file, download)
      : workFileUrl(file, download);
}

export const RESOURCE_KINDS = [
  "photo",
  "video",
  "document",
  "link",
  "key",
  "chat",
] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export const RESOURCE_KIND_LABEL: Record<ResourceKind, string> = {
  photo: "Photos",
  video: "Videos",
  document: "Documents",
  link: "Links",
  key: "Keys",
  chat: "From chat",
};

export function isKind(file: TaskFile, kind: ResourceKind) {
  if (kind === "chat") return Boolean(file.fromChat);
  const type = fileKind(file);
  if (kind === "photo") return type === "image";
  if (kind === "video") return type === "video";
  return kind === "document" && type !== "image" && type !== "video";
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

export type NewLink = { url: string; title: string };
export type LinkChange = {
  videoUrl?: string;
  links?: string;
  linkTitles?: Record<string, string>;
};

// Adds links to a task: links it already has are skipped, and the first
// video link becomes the task's video when it has none; the rest go in the
// links. A project has no video (hasVideo false). Null when there is nothing new.
export function withNewLinks(
  task: { videoUrl: string; links: string; linkTitles: Record<string, string> },
  entries: NewLink[],
  hasVideo = true,
): LinkChange | null {
  const known = new Set(
    [task.videoUrl.trim(), ...linkList(task.links)].filter(Boolean),
  );
  const fresh = entries.filter(
    (entry, index) =>
      entry.url &&
      !known.has(entry.url) &&
      entries.findIndex((other) => other.url === entry.url) === index,
  );
  if (!fresh.length) return null;
  const next: LinkChange = {};
  let rest = fresh;
  if (hasVideo && !task.videoUrl.trim()) {
    const video = fresh.find((entry) => isVideoLink(entry.url));
    if (video) {
      next.videoUrl = video.url;
      rest = fresh.filter((entry) => entry !== video);
    }
  }
  if (rest.length)
    next.links = [
      ...linkList(task.links),
      ...rest.map((entry) => entry.url),
    ].join("\n");
  const titles = { ...task.linkTitles };
  for (const entry of fresh)
    if (entry.title.trim()) titles[entry.url] = entry.title.trim();
  next.linkTitles = titles;
  return next;
}

// Keeps a title only for a link that is still there, 120 letters at most.
export function cleanTitles(
  titles: Record<string, string>,
  videoUrl: string | null,
  links: string,
) {
  const present = new Set(
    [videoUrl ?? "", ...links.split(/\r?\n/)]
      .map((line) => line.trim())
      .filter(Boolean),
  );
  const clean: Record<string, string> = {};
  for (const [link, title] of Object.entries(titles ?? {}).slice(0, 200)) {
    const words =
      typeof title === "string"
        ? title.replace(/\s+/g, " ").trim().slice(0, 120)
        : "";
    if (words && present.has(link)) clean[link] = words;
  }
  return clean;
}
