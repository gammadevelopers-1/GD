"use client";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

export function SaveBar({
  show,
  saving,
  error,
  onSave,
  onReset,
}: {
  show: boolean;
  saving: boolean;
  error?: string | null;
  onSave: () => void;
  onReset: () => void;
}) {
  if (!show) return null;

  return (
    <div className="pointer-events-none sticky bottom-4 z-30 flex justify-end pt-5">
      <div
        role="region"
        aria-label="Unsaved changes"
        className="bg-popover animate-in fade-in-0 slide-in-from-bottom-2 pointer-events-auto flex max-w-full flex-wrap items-center justify-end gap-2 rounded-3xl border border-black/[0.1] p-1.5 pl-4 shadow-lg duration-200 motion-reduce:animate-none"
      >
        {error ? (
          <span role="alert" className="text-destructive mr-1 text-[13px]">
            {error}
          </span>
        ) : (
          <span className="text-muted-foreground mr-1 text-[13px]">
            Unsaved changes
          </span>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={saving}
          onClick={onReset}
          className="h-10 rounded-full px-4 md:h-8"
        >
          Reset
        </Button>
        <Button
          type="button"
          disabled={saving}
          onClick={onSave}
          className="h-10 rounded-full px-4 md:h-8"
        >
          {saving ? <Spinner data-icon="inline-start" /> : null}
          Save changes
        </Button>
      </div>
    </div>
  );
}
