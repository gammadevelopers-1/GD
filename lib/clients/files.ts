import { fileUrl, type ChatFile } from "@/lib/chat/messages";

export const CLIENT_FILES_BUCKET = "app-client-files";

// A file the team and the client share on a project.
export type ClientFile = ChatFile & {
  id: string;
  title: string;
  addedBy: string | null;
  addedByName: string;
  addedByPhoto?: string | null;
  createdAt: string;
  tags: string[];
  // Sent in the chat. It goes away with its message.
  fromChat?: boolean;
};

// Always offered. Every payment has its proof here.
export const INVOICES = "Invoices";
export const CLIENT_TAG_MAX = 40;

export const clientTags = (files: ClientFile[]) => [
  INVOICES,
  ...[...new Set(files.flatMap((file) => file.tags))]
    .filter((tag) => tag !== INVOICES)
    .sort((a, b) => a.localeCompare(b)),
];

export const clientFileUrl = (file: ChatFile, download = false) => {
  if ("fromChat" in file && file.fromChat) return fileUrl(file, download);
  const id = "id" in file ? String(file.id) : "";
  return `/api/client-files/${id}${download ? "?download=1" : ""}`;
};
