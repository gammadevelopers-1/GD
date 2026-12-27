"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronsUpDown, Plus } from "lucide-react";

import { searchPeople } from "@/app/(admin)/sales/actions";
import { Choose } from "@/components/admin/sales/controls";
import { TemperaturePill } from "@/components/admin/sales/parts";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import type { Campaign, Person } from "@/lib/sales/types";

export function PersonPicker({
  campaign,
  disabled,
  placeholder,
  onPick,
  onAdd,
}: {
  campaign: string | null;
  disabled?: boolean;
  placeholder: string;
  onPick: (person: Person) => void;
  onAdd: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="lg"
          aria-label="Lead"
          disabled={disabled}
          className="border-input w-full justify-between px-3 font-normal"
        >
          <span className="text-muted-foreground truncate">{placeholder}</span>
          <ChevronsUpDown className="text-muted-foreground size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={12}
        className="w-(--radix-popover-trigger-width) min-w-72 p-1"
      >
        <PeopleSearch
          campaign={campaign}
          onPick={(person) => {
            onPick(person);
            setOpen(false);
          }}
          onAdd={(name) => {
            onAdd(name);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

type Found = { key: string; people: Person[]; more: boolean };

export function PeopleSearch({
  campaign = null,
  campaigns,
  onPick,
  onAdd,
  disabled,
}: {
  campaign?: string | null;
  campaigns?: Campaign[];
  onPick: (person: Person) => void;
  onAdd?: (name: string) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const adding = useRef(false);
  const text = query.trim();
  const inside = campaigns ? chosen || null : campaign;
  const key = JSON.stringify([inside, text]);
  const open = campaigns?.filter((item) => !item.archived) ?? [];

  useEffect(() => {
    let current = true;
    const timer = setTimeout(
      () => {
        searchPeople(text, inside)
          .then((answer) => current && setFound({ key, ...answer }))
          .catch(() => current && setFound({ key, people: [], more: false }));
      },
      text ? 250 : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text, inside, key]);

  const people = found?.people ?? [];
  const searching = found?.key !== key;

  const loadMore = async () => {
    if (adding.current || searching || !found?.more) return;
    adding.current = true;
    try {
      const next = await searchPeople(text, inside, found.people.length);
      setFound((before) => {
        if (!before || before.key !== key) return before;
        const have = new Set(before.people.map((person) => person.id));
        return {
          key,
          people: [
            ...before.people,
            ...next.people.filter((person) => !have.has(person.id)),
          ],
          more: next.more,
        };
      });
    } catch {
      setFound((before) => before && { ...before, more: false });
    } finally {
      adding.current = false;
    }
  };

  return (
    <Command
      shouldFilter={false}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || searching || people.length || !text)
          return;
        event.preventDefault();
        onAdd?.(text);
      }}
    >
      {open.length > 1 ? (
        <div className="p-1 pb-0">
          <Choose
            label="Campaign"
            value={chosen}
            onChange={setChosen}
            options={[
              { value: "", label: "All campaigns" },
              ...open.map((item) => ({
                value: item.id,
                label: item.name || "Untitled campaign",
              })),
            ]}
          />
        </div>
      ) : null}
      <CommandInput
        autoFocus
        value={query}
        onValueChange={setQuery}
        placeholder="Name, company or LinkedIn"
        className="outline-none!"
      />
      <CommandList
        onScroll={(event) => {
          const box = event.currentTarget;
          if (box.scrollHeight - box.scrollTop - box.clientHeight < 240)
            void loadMore();
        }}
        className="[scrollbar-width:thin] overscroll-contain"
      >
        <CommandGroup>
          {people.map((person) => (
            <CommandItem
              key={person.id}
              value={person.id}
              disabled={disabled}
              onSelect={() => onPick(person)}
              className="min-h-11"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {person.fullName || "No name"}
                </span>
                <span className="text-muted-foreground block truncate text-xs">
                  {person.company || "No company"}
                </span>
              </span>
              <TemperaturePill value={person.temperature} />
            </CommandItem>
          ))}
          {searching || found?.more ? (
            <p className="text-muted-foreground flex items-center gap-2 px-2 py-2.5 text-sm">
              <Spinner />
              {searching ? "Searching" : "Loading more"}
            </p>
          ) : !people.length ? (
            <p className="text-muted-foreground px-2 py-2.5 text-sm">
              No one found
            </p>
          ) : null}
        </CommandGroup>
      </CommandList>
      {onAdd ? (
        <Button
          type="button"
          variant="ghost"
          onClick={() => onAdd(text)}
          className="text-gd-green-deep mt-1 min-h-10 justify-start px-3 font-semibold"
        >
          <Plus data-icon="inline-start" />
          <span className="truncate">
            {text ? `Add \u201c${text}\u201d` : "Add a new person"}
          </span>
        </Button>
      ) : null}
    </Command>
  );
}
