"use client";

import { useState, useSyncExternalStore } from "react";
import { Copy, Link2, Link2Off, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { shareBrief, shareNotes } from "@/app/(admin)/sales/actions";
import { useSave } from "@/components/admin/sales/use-save";
import { Problem } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { briefPath, notesPath } from "@/lib/sales/share";

const KINDS = {
  meeting: { share: shareBrief, path: briefPath },
  lead: { share: shareNotes, path: notesPath },
};

const still = () => () => {};

export function ShareBrief({
  kind,
  target,
  token: saved,
  size = "admin-lg",
}: {
  kind: keyof typeof KINDS;
  target: string;
  token: string | null;
  size?: "admin" | "admin-lg";
}) {
  const { share, path } = KINDS[kind];
  const copy = async (token: string) => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}${path(token)}`,
      );
      toast.success("Link copied");
    } catch {}
  };
  const [token, setToken] = useState(saved);
  const [open, setOpen] = useState(false);
  const { pending, problem, save } = useSave();
  const origin = useSyncExternalStore(
    still,
    () => window.location.origin,
    () => "",
  );

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) return;
        if (token) {
          void copy(token);
          return;
        }
        save(() => share(target, true), {
          done: (made) => {
            if (!made) return;
            setToken(made);
            void copy(made);
          },
        });
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="admin-secondary" size={size} className="text-[13px]!">
          <Link2 className="size-4" />
          Share
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(92vw,24rem)] rounded-[14px] p-3"
      >
        {token ? (
          <div className="space-y-2.5">
            <div className="flex gap-2">
              <Input
                variant="admin-sm"
                readOnly
                value={`${origin}${path(token)}`}
                aria-label="Share link"
                onFocus={(event) => event.currentTarget.select()}
                className="min-w-0 flex-1 text-[12.5px]"
              />
              <Button
                variant="admin-primary"
                size="admin-sm"
                onClick={() => void copy(token)}
                className="text-[12.5px]!"
              >
                <Copy className="size-3.5" />
                Copy
              </Button>
            </div>
            <Button
              variant="admin-ghost"
              size="admin-xs"
              disabled={pending}
              onClick={() =>
                save(() => share(target, false), {
                  notice: "Link turned off",
                  done: () => {
                    setToken(null);
                    setOpen(false);
                  },
                })
              }
              className="text-[12px]! text-red-700/80 hover:bg-red-50 hover:text-red-700"
            >
              <Link2Off className="size-3.5" />
              Turn off link
            </Button>
            {problem ? <Problem>{problem.message}</Problem> : null}
          </div>
        ) : problem ? (
          <Problem>{problem.message}</Problem>
        ) : (
          <p className="flex items-center gap-2 px-1 py-1.5 text-[12.5px] text-black/55">
            <Loader2 className="size-3.5 animate-spin" />
            Making the link
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
