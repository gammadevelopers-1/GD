"use client";

import { useState } from "react";
import { Check, Loader2, Plus } from "lucide-react";

import { addProfile } from "@/app/(admin)/sales/actions";
import { Problem, profileTile } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FOCUS_RING } from "@/lib/admin-ui";
import type { LinkedinProfile } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

type Choice = Pick<LinkedinProfile, "id" | "name" | "color">;

export function ProfilePicker({
  profiles,
  value,
  onChange,
}: {
  profiles: LinkedinProfile[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [added, setAdded] = useState<Choice[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const list: Choice[] = [
    ...profiles.filter((item) => !item.archived || item.id === value),
    ...added.filter((item) => !profiles.some((known) => known.id === item.id)),
  ];

  const create = async () => {
    const clean = name.trim();
    if (!clean || busy) return;
    const same = list.find(
      (item) => item.name.toLowerCase() === clean.toLowerCase(),
    );
    if (same) {
      onChange(same.id);
      setName("");
      return;
    }
    setBusy(true);
    setProblem(null);
    const saved = await addProfile(clean);
    setBusy(false);
    if (!saved.ok) {
      setProblem(saved.message);
      return;
    }
    setAdded((before) => [
      ...before,
      { id: saved.data, name: clean, color: profiles.length + before.length },
    ]);
    onChange(saved.data);
    setName("");
  };

  return (
    <div className="space-y-2.5">
      {list.length ? (
        <div
          role="radiogroup"
          aria-label="LinkedIn profile"
          className="flex flex-wrap gap-1.5"
        >
          {list.map((item) => {
            const on = item.id === value;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange(on ? "" : item.id)}
                className={cn(
                  "inline-flex h-9 items-center gap-2 rounded-lg border px-2.5 text-[12.5px] font-medium transition-colors duration-150",
                  on
                    ? "border-black/80 bg-white text-black shadow-[0_0_0_1px_rgba(0,0,0,0.8)]"
                    : "border-black/10 bg-white text-black/70 hover:border-black/25 hover:text-black",
                  FOCUS_RING,
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "grid size-5 place-items-center rounded-[5px] text-[10px] font-bold text-white uppercase",
                    profileTile(item.color),
                  )}
                >
                  {on ? (
                    <Check className="size-3" />
                  ) : (
                    item.name.trim().charAt(0) || "?"
                  )}
                </span>
                {item.name}
              </button>
            );
          })}
        </div>
      ) : null}
      <div className="flex gap-2">
        <Input
          variant="admin"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void create();
            }
          }}
          placeholder={list.length ? "Or type a new profile" : "Profile name"}
          aria-label="New LinkedIn profile"
          maxLength={80}
          className="h-9 text-[13px]"
        />
        <Button
          type="button"
          variant="admin-secondary"
          size="admin"
          disabled={!name.trim() || busy}
          onClick={() => void create()}
          className="shrink-0 text-[13px]! font-medium!"
        >
          {busy ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Plus className="size-3.5" />
          )}
          Add
        </Button>
      </div>
      {problem ? <Problem>{problem}</Problem> : null}
    </div>
  );
}
