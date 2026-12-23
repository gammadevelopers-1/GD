"use client";

import { useState } from "react";
import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react";

import {
  addProfile,
  archiveSetup,
  renameProfile,
} from "@/app/(admin)/sales/actions";
import { FormDialog } from "@/components/admin/sales/controls";
import { Problem, profileTile } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { LinkedinProfile } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

export function ProfilesDialog({
  open,
  profiles,
  onClose,
}: {
  open: boolean;
  profiles: LinkedinProfile[];
  onClose: () => void;
}) {
  return (
    <FormDialog open={open} onClose={onClose} title="LinkedIn profiles">
      <div className="space-y-4">
        <AddProfile profiles={profiles} />
        {profiles.length ? (
          <ul className="divide-border divide-y">
            {profiles.map((item) => (
              <ProfileLine key={item.id} item={item} />
            ))}
          </ul>
        ) : null}
      </div>
    </FormDialog>
  );
}

function AddProfile({ profiles }: { profiles: LinkedinProfile[] }) {
  const [name, setName] = useState("");
  const { pending, problem, setProblem, save } = useSave();
  return (
    <form
      className="space-y-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        const clean = name.trim();
        if (!clean || pending) return;
        const same = profiles.some(
          (item) =>
            !item.archived && item.name.toLowerCase() === clean.toLowerCase(),
        );
        if (same) {
          setProblem({ message: `${clean} is already in the list.` });
          return;
        }
        save(() => addProfile(clean), {
          notice: `${clean} added`,
          done: () => setName(""),
        });
      }}
    >
      <div className="flex gap-2">
        <Input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Profile name"
          aria-label="New LinkedIn profile"
          maxLength={80}
          autoFocus
          className="h-9"
        />
        <Button type="submit" size="lg" disabled={pending} className="h-9">
          {pending ? <Spinner /> : <Plus data-icon="inline-start" />}
          Add profile
        </Button>
      </div>
      {problem ? <Problem>{problem.message}</Problem> : null}
    </form>
  );
}

function ProfileLine({ item }: { item: LinkedinProfile }) {
  const [name, setName] = useState<string | null>(null);
  const { pending, problem, setProblem, save } = useSave();
  const stop = () => {
    setName(null);
    setProblem(null);
  };

  if (name !== null)
    return (
      <li className="py-2.5">
        <form
          className="space-y-2.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (pending) return;
            if (name.trim() === item.name) return stop();
            save(() => renameProfile(item.id, name), {
              notice: "Profile renamed",
              done: stop,
            });
          }}
        >
          <div className="flex gap-2">
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                event.preventDefault();
                event.stopPropagation();
                stop();
              }}
              aria-label={`New name for ${item.name}`}
              maxLength={80}
              autoFocus
              className="h-8"
            />
            <Button type="submit" size="lg" disabled={pending}>
              {pending ? <Spinner /> : null}
              Save
            </Button>
            <Button type="button" variant="ghost" size="lg" onClick={stop}>
              Cancel
            </Button>
          </div>
          {problem ? <Problem>{problem.message}</Problem> : null}
        </form>
      </li>
    );

  return (
    <li className="flex items-center gap-2.5 py-2.5">
      <span
        aria-hidden
        className={cn(
          "size-2.5 shrink-0 rounded-full",
          profileTile(item.color),
          item.archived && "opacity-40",
        )}
      />
      <span
        className={cn(
          "min-w-0 flex-1 truncate text-sm",
          item.archived && "text-muted-foreground",
        )}
      >
        {item.name}
        {item.archived ? " (archived)" : null}
      </span>
      {item.archived ? null : (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={pending}
          aria-label={`Rename ${item.name}`}
          title="Rename"
          onClick={() => setName(item.name)}
        >
          <Pencil />
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        disabled={pending}
        aria-label={`${item.archived ? "Restore" : "Archive"} ${item.name}`}
        title={item.archived ? "Restore" : "Archive"}
        onClick={() =>
          save(() => archiveSetup("profile", item.id, !item.archived), {
            notice: item.archived ? "Profile restored" : "Profile archived",
            loud: true,
          })
        }
      >
        {pending ? (
          <Spinner />
        ) : item.archived ? (
          <ArchiveRestore />
        ) : (
          <Archive />
        )}
      </Button>
    </li>
  );
}
