import { wordPattern } from "@/lib/chat/search";

export function Marked({ text, words }: { text: string; words: string }) {
  if (!words) return text;
  return text.split(wordPattern(words)).map((part, index) =>
    index % 2 ? (
      <mark
        key={index}
        className="text-gd-dark-background rounded-xs bg-amber-300 dark:text-white"
      >
        {part}
      </mark>
    ) : (
      part
    ),
  );
}
