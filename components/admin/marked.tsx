import { wordPattern } from "@/lib/chat/search";

export function Marked({ text, words }: { text: string; words: string }) {
  if (!words) return text;
  return text.split(wordPattern(words)).map((part, index) =>
    index % 2 ? (
      <mark key={index} className="text-foreground rounded-xs bg-amber-300">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}
