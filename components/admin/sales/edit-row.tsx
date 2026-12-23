"use client";

import { useRef, useState } from "react";
import { Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";

import { useCanChange } from "@/components/admin/can-change";
import { Problem } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { SalesResult } from "@/data/sales";
import { cn } from "@/lib/utils";

const ROW =
  "grid grid-cols-[6.75rem_minmax(0,1fr)] gap-x-3 text-[13px] leading-6";

export function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn(ROW, "py-1")}>
      <span className="text-muted-foreground">{label}</span>
      <div className="min-w-0 break-words whitespace-pre-wrap">{children}</div>
    </div>
  );
}

export function EditRow({
  label,
  value,
  shown = value,
  href,
  long,
  onSave,
  ...props
}: {
  label: string;
  value: string;
  shown?: string;
  href?: string;
  long?: boolean;
  onSave: (value: string) => Promise<SalesResult<string>>;
} & Pick<
  React.ComponentProps<"input">,
  "type" | "inputMode" | "placeholder" | "maxLength"
>) {
  const [draft, setDraft] = useState<string | null>(null);
  const dropped = useRef(false);
  const canChange = useCanChange();
  const { pending, problem, setProblem, save } = useSave();

  const close = () => {
    setDraft(null);
    setProblem(null);
  };
  const commit = () => {
    if (draft === null || dropped.current || pending) return;
    const next = draft.trim();
    if (next === value) return close();
    save(() => onSave(next), {
      notice: next ? `${label} saved` : `${label} removed`,
      done: close,
    });
  };
  const edit = () => {
    dropped.current = false;
    setDraft(value);
  };
  const field = {
    "aria-label": label,
    value: draft ?? "",
    autoFocus: true,
    readOnly: pending,
    maxLength: props.maxLength,
    onBlur: commit,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        dropped.current = true;
        close();
      }
      if (event.key === "Enter" && (!long || event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        commit();
      }
    },
  };

  if (draft !== null)
    return (
      <div className={cn(ROW, "py-0.5", pending && "opacity-60")}>
        <span className="text-muted-foreground py-0.5">{label}</span>
        <div className="min-w-0">
          {long ? (
            <Textarea
              {...field}
              onChange={(event) => setDraft(event.target.value)}
              className="field-sizing-content max-h-72 min-h-20 bg-white px-2 leading-5 md:text-[13px]"
            />
          ) : (
            <Input
              {...field}
              type={props.type}
              inputMode={props.inputMode}
              placeholder={props.placeholder}
              onChange={(event) => setDraft(event.target.value)}
              className="h-7 bg-white px-2 md:text-[13px]"
            />
          )}
          {problem ? (
            <Problem className="mt-1.5">{problem.message}</Problem>
          ) : null}
        </div>
      </div>
    );

  if (!value && !canChange) return null;

  return (
    <div
      className={cn(
        ROW,
        "group/row -mx-2 rounded-lg px-2 py-1 transition-colors duration-150 hover:bg-white",
      )}
    >
      <span className="text-muted-foreground">{label}</span>
      <div className="flex min-w-0 items-start gap-1">
        <Button
          type="button"
          variant="bare"
          size="none"
          aria-label={canChange ? `Edit ${label}` : undefined}
          disabled={!canChange}
          onClick={edit}
          className={cn(
            "min-w-0 flex-1 cursor-text justify-start rounded text-left text-[13px] leading-6 font-normal disabled:opacity-100",
            long ? "line-clamp-6 block whitespace-pre-wrap" : "block truncate",
            value ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {shown || "Add"}
        </Button>
        {value && !long ? (
          <span className="flex h-6 shrink-0 items-center opacity-0 transition-opacity duration-150 group-focus-within/row:opacity-100 group-hover/row:opacity-100 [@media(hover:none)]:opacity-100">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Copy ${label}`}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(value);
                  toast.success(`${label} copied`);
                } catch {
                  toast.error("Could not copy it.");
                }
              }}
            >
              <Copy />
            </Button>
            {href ? (
              <Button asChild variant="ghost" size="icon-xs">
                <a
                  href={href}
                  target={href.startsWith("http") ? "_blank" : undefined}
                  rel="noopener noreferrer"
                  aria-label={`Open ${label}`}
                >
                  <ExternalLink />
                </a>
              </Button>
            ) : null}
          </span>
        ) : null}
      </div>
    </div>
  );
}
