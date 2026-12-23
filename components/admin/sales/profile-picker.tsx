"use client";

import { useState } from "react";
import { Check, Plus } from "lucide-react";

import { addProfile } from "@/app/(admin)/sales/actions";
import {
  Problem,
  profileTile,
  profileTint,
} from "@/components/admin/sales/parts";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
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
        <ToggleGroup
          type="single"
          aria-label="LinkedIn profile"
          value={value}
          onValueChange={onChange}
          className="w-full flex-wrap gap-2"
        >
          {list.map((item) => (
            <ToggleGroupItem
              key={item.id}
              value={item.id}
              className={cn(
                "text-foreground data-[state=on]:ring-foreground h-9 max-w-full min-w-0 shrink gap-2 rounded-lg! px-3 font-normal data-[state=on]:font-medium data-[state=on]:ring-[1.5px] md:h-8",
                profileTint(item.color),
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "grid size-4 shrink-0 place-items-center rounded-full text-white",
                  profileTile(item.color),
                )}
              >
                {item.id === value ? <Check className="size-3" /> : null}
              </span>
              <span className="truncate">{item.name}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      ) : null}
      <InputGroup className="h-9 md:h-8">
        <InputGroupInput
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
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            variant="secondary"
            disabled={busy}
            onClick={() => void create()}
          >
            {busy ? <Spinner /> : <Plus />}
            Add
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {problem ? <Problem>{problem}</Problem> : null}
    </div>
  );
}
