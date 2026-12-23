"use client";

import { useState, useSyncExternalStore } from "react";
import { Copy, Link2, Link2Off } from "lucide-react";
import { toast } from "sonner";

import { useCanChange, WriteOnly } from "@/components/admin/can-change";
import { shareBrief, shareNotes } from "@/app/(admin)/sales/actions";
import { useSave } from "@/components/admin/sales/use-save";
import { Problem } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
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
}: {
  kind: keyof typeof KINDS;
  target: string;
  token: string | null;
}) {
  const { share, path } = KINDS[kind];
  const canChange = useCanChange();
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

  if (!token && !canChange) return null;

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
        <Button variant="outline" size="lg">
          <Link2 data-icon="inline-start" />
          Share
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(92vw,24rem)] p-3">
        {token ? (
          <div className="space-y-2.5">
            <InputGroup className="h-9 md:h-8">
              <InputGroupInput
                readOnly
                value={`${origin}${path(token)}`}
                aria-label="Share link"
                onFocus={(event) => event.currentTarget.select()}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  variant="default"
                  onClick={() => void copy(token)}
                >
                  <Copy />
                  Copy
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            <WriteOnly>
              <Button
                variant="ghost"
                size="sm"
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
                className="hover:text-destructive text-red-700/80 hover:bg-red-50"
              >
                {pending ? (
                  <Spinner data-icon="inline-start" />
                ) : (
                  <Link2Off data-icon="inline-start" />
                )}
                Turn off link
              </Button>
            </WriteOnly>
            {problem ? <Problem>{problem.message}</Problem> : null}
          </div>
        ) : problem ? (
          <Problem>{problem.message}</Problem>
        ) : (
          <p className="text-muted-foreground flex items-center gap-2 px-1 py-1.5 text-sm">
            <Spinner />
            Making the link
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
