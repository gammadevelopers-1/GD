"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Download, ExternalLink, Mail } from "lucide-react";
import { toast } from "sonner";

import { filesToSend, type SendFile } from "@/app/(admin)/sales/actions";
import { FormField } from "@/components/admin/sales/controls";
import { Nothing } from "@/components/admin/sales/parts";
import { PanelSkeleton } from "@/components/admin/sales/skeletons";
import { useTick } from "@/components/admin/sales/use-tick";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { DialogFooter } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import type { Step } from "@/lib/sales/types";

async function copy(text: string, notice: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(notice);
  } catch {
    toast.error("Could not copy it.");
  }
}

export function SendForm({ step, onDone }: { step: Step; onDone: () => void }) {
  const [files, setFiles] = useState<SendFile[] | null>(null);
  const { pending, finish } = useTick(step);
  useEffect(() => {
    let live = true;
    filesToSend()
      .catch(() => [])
      .then((found) => {
        if (live) setFiles(found);
      });
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="space-y-4">
      {step.sendTo ? (
        <FormField label="To">
          <div className="flex items-center gap-1.5">
            <span className="min-w-0 flex-1 truncate text-sm">
              {step.sendTo}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              aria-label="Copy the email"
              title="Copy the email"
              onClick={() => copy(step.sendTo ?? "", "Email copied")}
            >
              <Copy />
            </Button>
            <Button asChild variant="ghost" size="icon-lg">
              <a
                href={`mailto:${step.sendTo}`}
                aria-label="Write the email"
                title="Write the email"
              >
                <Mail />
              </a>
            </Button>
          </div>
        </FormField>
      ) : null}
      <FormField label="From Portfolio and Documents">
        {files === null ? (
          <PanelSkeleton rows={2} />
        ) : files.length ? (
          <Command className="border-border h-auto rounded-xl border p-0">
            <CommandInput placeholder="Find a file" className="outline-none!" />
            <CommandList className="max-h-56 p-1">
              <CommandEmpty>No such file.</CommandEmpty>
              {files.map((file) => (
                <CommandItem
                  key={file.id}
                  value={`${file.name} ${file.id}`}
                  onSelect={() =>
                    file.from === "Portfolio"
                      ? copy(file.url, "Link copied")
                      : window.open(file.url, "_blank", "noopener")
                  }
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{file.name}</span>
                    <span className="text-muted-foreground block text-xs">
                      {file.from}
                    </span>
                  </span>
                  {file.from === "Portfolio" ? (
                    <>
                      <Button
                        asChild
                        variant="ghost"
                        size="icon"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <a
                          href={file.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${file.name}`}
                        >
                          <ExternalLink />
                        </a>
                      </Button>
                      <Copy aria-label="Copy the link" />
                    </>
                  ) : (
                    <Download aria-label="Download" />
                  )}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        ) : (
          <Nothing>Nothing there yet.</Nothing>
        )}
      </FormField>
      <DialogFooter>
        <Button type="button" variant="ghost" size="lg" onClick={onDone}>
          Close
        </Button>
        <Button
          type="button"
          size="lg"
          disabled={pending}
          onClick={() => finish(onDone)}
        >
          {pending ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <Check data-icon="inline-start" />
          )}
          Mark as sent
        </Button>
      </DialogFooter>
    </div>
  );
}
