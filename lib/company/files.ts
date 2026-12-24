import type { ChatFile } from "@/lib/chat/messages";

export const COMPANY_FILES_BUCKET = "app-company-files";
export const COMPANY_FILE_MAX = 50 * 1024 * 1024;
export const COMPANY_FILES_AT_ONCE = 20;

// The folder is also the tab that opens it.
export type CompanyFolder = "portfolio" | "documents";

export type Shot = ChatFile & { id: string };

export type PortfolioItem = {
  id: string;
  name: string;
  liveUrl: string;
  repoUrl: string;
  notes: string;
  hasLogin: boolean;
  shots: Shot[];
};

export type CompanyDocument = ChatFile & {
  id: string;
  title: string;
  tags: string[];
  createdAt: string;
};

// portfolio/<account>/<uuid>-<name>, or documents/...
export function companyFolder(path: string): CompanyFolder | null {
  const match =
    /^(portfolio|documents)\/[0-9a-f-]{36}\/[0-9a-f-]{36}-[\w.-]{1,80}$/i.exec(
      path,
    );
  return match ? (match[1] as CompanyFolder) : null;
}

export function companyFileUrl(
  file: { path: string; name: string },
  download = false,
) {
  if (file.path.startsWith("blob:")) return file.path;
  const query = new URLSearchParams({ path: file.path });
  if (download) query.set("name", file.name);
  return `/api/company/file?${query}`;
}

// "Rent agreement.pdf" becomes "Rent agreement".
export const titleOf = (fileName: string) =>
  fileName
    .replace(/\.[^.]{1,8}$/, "")
    .replace(/_+/g, " ")
    .trim()
    .slice(0, 200) || fileName.slice(0, 200);
