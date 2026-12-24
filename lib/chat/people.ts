export type ChatPerson = {
  id: string;
  name: string;
  photo: string | null;
  seenAt: string | null;
  online: boolean;
  typing: boolean;
  // When they last had this chat open.
  readAt?: string | null;
};

export function chatPhotoUrl(path: unknown) {
  return path
    ? `/api/chat/photo?${new URLSearchParams({ path: String(path) })}`
    : null;
}

export const EVERYONE = ["everyone", "team", "all"];

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Longest names first, so "@Ali Khan" is not read as "@Ali".
export function mentionPattern(names: string[]) {
  const all = [...new Set([...names, ...EVERYONE])]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(escape);
  return new RegExp(
    `(?<![\\p{L}\\p{N}_.])(@(?:${all.join("|")}))(?![\\p{L}\\p{N}_])`,
    "giu",
  );
}
