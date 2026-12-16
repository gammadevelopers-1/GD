"use client";

import { useRef, useState } from "react";
import { FileUp, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

let held: File | null = null;

export function holdFile(file: File) {
  held = file;
}

export function takeFile() {
  const file = held;
  held = null;
  return file;
}

export function CsvDrop({
  onFile,
  label = "Drop a CSV here or browse",
  hint,
  className,
}: {
  onFile: (file: File) => void;
  label?: string;
  hint?: string;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const Icon = over ? FileUp : Upload;
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".csv,.tsv,.txt,text/csv"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const picked = event.target.files?.[0];
          event.target.value = "";
          if (picked) onFile(picked);
        }}
      />
      <Button
        type="button"
        variant="admin-dashed"
        size="none"
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          const picked = event.dataTransfer.files[0];
          if (picked) onFile(picked);
        }}
        className={cn(
          "group min-h-44 flex-col gap-0 text-center",
          over && "border-brand/60 bg-brand/[0.06] text-gd-green-deep",
          className,
        )}
      >
        <span
          className={cn(
            "group-hover:bg-brand/15 grid size-11 place-items-center rounded-2xl bg-black/[0.045] transition-colors duration-150",
            over && "bg-brand/15",
          )}
        >
          <Icon className="size-[18px]" />
        </span>
        <span className="mt-4 text-[13px] font-semibold">{label}</span>
        {hint ? (
          <span className="mt-1.5 text-xs font-normal text-black/45">
            {hint}
          </span>
        ) : null}
      </Button>
    </>
  );
}
