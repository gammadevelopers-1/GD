import { fileKind, isVoice, type ChatMessage } from "@/lib/chat/messages";

export type SearchHit = {
  id: string;
  title: string;
  text: string;
  note: string;
};

export function wordPattern(words: string) {
  const safe = words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(${safe})`, "gi");
}

// The part of the message around the words, or the file that matches.
export function matchedText(message: ChatMessage, words: string) {
  if (message.deleted || message.activity) return null;
  const at = message.body.search(wordPattern(words));
  if (at >= 0) {
    const from = at > 40 ? at - 30 : 0;
    const part = message.body.slice(from, from + 160).replace(/\s+/g, " ");
    return from ? `...${part}` : part;
  }
  const word = words.toLowerCase();
  const file = message.files.find(
    (item) => !isVoice(item) && item.name.toLowerCase().includes(word),
  );
  if (!file) return null;
  const kind = fileKind(file);
  return `${kind === "image" ? "Photo" : kind === "video" ? "Video" : "File"}: ${file.name}`;
}
