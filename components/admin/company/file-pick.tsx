"use client";

import { useRef } from "react";
import { Paperclip, X } from "lucide-react";

import { pickCompanyFiles } from "@/components/admin/company/send-files";
import { Button } from "@/components/ui/button";
import type { PickedFile } from "@/lib/chat/upload";

// One file for a form, with a button to take it off again.
export function FilePick({
  label,
  file,
  onFile,
  accept,
  pick = pickCompanyFiles,
}: {
  label: string;
  file: PickedFile | null;
  onFile: (file: PickedFile | null) => void;
  accept?: string;
  pick?: (files: File[]) => Promise<PickedFile[]>;
}) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <input
        ref={picker}
        type="file"
        hidden
        accept={accept}
        aria-label={label}
        onChange={async (event) => {
          const chosen = [...(event.target.files ?? [])];
          event.target.value = "";
          const [picked] = await pick(chosen);
          if (picked) onFile(picked);
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="min-w-0 shrink"
        onClick={() => picker.current?.click()}
      >
        <Paperclip data-icon="inline-start" />
        <span className="truncate">{file ? file.file.name : label}</span>
      </Button>
      {file ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Take the file off"
          className="size-10 md:size-8"
          onClick={() => onFile(null)}
        >
          <X />
        </Button>
      ) : null}
    </div>
  );
}
