"use client";

import {
  EmojiPicker,
  EmojiPickerContent,
  EmojiPickerSearch,
} from "@/components/ui/emoji-picker";

export default function EmojiPanel({
  onPick,
}: {
  onPick: (emoji: string) => void;
}) {
  return (
    <EmojiPicker
      className="h-80 w-full"
      columns={8}
      emojibaseUrl="/emoji"
      onEmojiSelect={({ emoji }) => onPick(emoji)}
    >
      <EmojiPickerSearch placeholder="Search emoji" />
      <EmojiPickerContent />
    </EmojiPicker>
  );
}
