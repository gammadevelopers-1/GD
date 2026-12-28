import type { ChatFile } from "@/lib/chat/messages";
import type { TaskFile } from "@/lib/work/resources";

export const COMPANY_FILES_BUCKET = "app-company-files";
export const COMPANY_FILES_AT_ONCE = 20;

// The folder is also the tab that opens it.
export type CompanyFolder = "portfolio" | "documents";

export type PortfolioItem = {
  id: string;
  name: string;
  liveUrl: string;
  repoUrl: string;
  notes: string;
  hasLogin: boolean;
  files: TaskFile[];
  links: string;
  linkTitles: Record<string, string>;
};

// more: extra logins that were typed in the old box.
export type DemoLogin = { email: string; password: string; more: string };

const EMAIL_WORD = /^(e-?mail|user(\s?name)?|login)\s*[:=]\s*/i;
const PASSWORD_WORD = /^pass(word|code)?\s*[:=]\s*/i;

export function readLogin(text: string): DemoLogin {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const pair = (email = "", password = "", more: string[] = []) => ({
    email: email.replace(EMAIL_WORD, ""),
    password: password.replace(PASSWORD_WORD, ""),
    more: more.join("\n"),
  });
  const [first = "", second = "", ...rest] = lines;
  if (EMAIL_WORD.test(first))
    return PASSWORD_WORD.test(second)
      ? pair(first, second, rest)
      : pair(first, "", lines.slice(1));
  if (PASSWORD_WORD.test(first)) return pair("", first, lines.slice(1));
  // Typed before there were two boxes.
  if (lines.length === 1) {
    const parts = first.split(/\s*[/|,]\s*|\s+/);
    return parts.length === 2
      ? pair(...(parts as [string, string]))
      : pair(first);
  }
  return first.includes("@") && !/\s/.test(first) && !second.includes("@")
    ? pair(first, second, rest)
    : pair("", "", lines);
}

export const loginText = ({ email, password, more }: DemoLogin) =>
  [
    email.trim() && `Email: ${email.trim()}`,
    password.trim() && `Password: ${password.trim()}`,
    more.trim(),
  ]
    .filter(Boolean)
    .join("\n");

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
