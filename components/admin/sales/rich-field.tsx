"use client";

import { useRef, useState } from "react";

import {
  IdeaEditor,
  type IdeaEditorHandle,
} from "@/components/admin/projects/idea-editor";
import {
  FormatButton,
  FormatOverlay,
  type FormatState,
} from "@/components/admin/sales/format-button";
import { FieldTitle } from "@/components/ui/field";
import type { Doc } from "@/lib/sales/brief";
import { cn } from "@/lib/utils";

// The rich text box inside a form. Change the version to fill it again.
export function RichField({
  label,
  doc,
  version = 0,
  placeholder,
  onChange,
  className,
}: {
  label: string;
  doc: Doc;
  version?: number;
  placeholder: string;
  onChange: (doc: unknown) => void;
  className?: string;
}) {
  const box = useRef<IdeaEditorHandle>(null);
  const [formatting, setFormatting] = useState<FormatState | null>(null);
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <FieldTitle>{label}</FieldTitle>
        <FormatButton editor={box} onProgress={setFormatting} />
      </div>
      <div className="relative">
        <div
          aria-busy={Boolean(formatting)}
          className={cn(
            "border-border bg-card has-[[contenteditable=true]:focus]:border-ring flex h-80 flex-col overflow-hidden rounded-xl border transition duration-200",
            formatting && "pointer-events-none opacity-55 select-none",
            className,
          )}
        >
          <IdeaEditor
            ref={box}
            key={version}
            initialDoc={doc}
            editable
            onChange={onChange}
            placeholder={placeholder}
          />
        </div>
        <FormatOverlay state={formatting} />
      </div>
    </div>
  );
}
