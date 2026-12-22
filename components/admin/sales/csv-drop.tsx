"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { FileDown, FileUp } from "lucide-react";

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

function usePageDrop(onFile: (file: File) => void) {
  const [over, setOver] = useState(false);
  const take = useEffectEvent(onFile);
  useEffect(() => {
    let depth = 0;
    const files = (event: DragEvent) =>
      event.dataTransfer?.types.includes("Files") ?? false;
    const enter = (event: DragEvent) => {
      if (!files(event)) return;
      depth += 1;
      setOver(true);
    };
    const leave = (event: DragEvent) => {
      if (!files(event)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setOver(false);
    };
    const hold = (event: DragEvent) => {
      if (files(event)) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      if (!files(event)) return;
      event.preventDefault();
      depth = 0;
      setOver(false);
      const picked = event.dataTransfer?.files[0];
      if (picked) take(picked);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", hold);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", hold);
      window.removeEventListener("drop", drop);
    };
  }, []);
  return over;
}

export function CsvDrop({
  onFile,
  className,
}: {
  onFile: (file: File) => void;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const over = usePageDrop(onFile);
  const Icon = over ? FileDown : FileUp;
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
        variant="outline"
        onClick={() => input.current?.click()}
        className={cn(
          "bg-muted hover:bg-secondary border-input h-auto min-h-56 w-full flex-col gap-0 rounded-2xl border-dashed text-center whitespace-normal transition-colors duration-200",
          over && "border-gd-green bg-good-soft hover:bg-good-soft",
          className,
        )}
      >
        <span
          className={cn(
            "grid size-12 place-items-center rounded-xl bg-white shadow-xs transition-transform duration-200",
            over && "-translate-y-1 scale-110",
          )}
        >
          <Icon className="text-gd-green-deep size-5" />
        </span>
        <span className="mt-4 text-base font-medium">
          {over ? "Drop it here" : "Drop a CSV anywhere on this page"}
        </span>
        <span className="text-muted-foreground mt-1 text-[13px] font-normal">
          or click to choose a file
        </span>
      </Button>
    </>
  );
}
