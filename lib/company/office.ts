export type Reader = {
  id: string;
  name: string;
  photo: string | null;
  readAt: string;
};

export type Announcement = {
  id: string;
  body: string;
  createdAt: string;
  // First to read comes first. The writer is not counted.
  readers: Reader[];
  team: number;
};

export const ANNOUNCEMENT_MAX = 2000;

export type ConfidentialItem = {
  id: string;
  title: string;
  folderId: string | null;
  updatedAt: string;
};

export type ConfidentialFolder = {
  id: string;
  name: string;
  parentId: string | null;
};

// From the top folder down to this one.
export function folderTrail(folders: ConfidentialFolder[], id: string | null) {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const trail: ConfidentialFolder[] = [];
  let at = id ? byId.get(id) : undefined;
  while (at && !trail.includes(at)) {
    trail.unshift(at);
    at = at.parentId ? byId.get(at.parentId) : undefined;
  }
  return trail;
}

export const folderPath = (folders: ConfidentialFolder[], id: string | null) =>
  folderTrail(folders, id)
    .map((folder) => folder.name)
    .join(" / ");

// Every folder, each one right after the folder it is in.
export function folderTree(
  folders: ConfidentialFolder[],
  parentId: string | null = null,
  depth = 0,
): { folder: ConfidentialFolder; depth: number }[] {
  return folders
    .filter((folder) => folder.parentId === parentId)
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((folder) => [
      { folder, depth },
      ...folderTree(folders, folder.id, depth + 1),
    ]);
}
