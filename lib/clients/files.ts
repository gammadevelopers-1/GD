import type { ChatFile } from "@/lib/chat/messages";

export const CLIENT_FILES_BUCKET = "app-client-files";
export const CLIENT_FILE_MAX = 50 * 1024 * 1024;

// A file the team and the client share on a project.
export type ClientFile = ChatFile & {
  id: string;
  title: string;
  addedBy: string | null;
  addedByName: string;
  createdAt: string;
};

export const clientFileUrl = (file: ChatFile, download = false) => {
  const id = "id" in file ? String(file.id) : "";
  return `/api/client-files/${id}${download ? "?download=1" : ""}`;
};
