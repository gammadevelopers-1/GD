"use client";

import { useEffect, useState } from "react";
import { ChevronsUpDown, Plus } from "lucide-react";

import { searchPeople } from "@/app/(admin)/sales/actions";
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
import type { Person } from "@/lib/sales/types";

export function PersonPicker({
  label,
  onPick,
  onAdd,
}: {
  label: string | null;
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
          aria-label="Person"
          className="border-input w-full justify-between px-3 font-normal"
        >
          <span
            className={
              label ? "text-foreground truncate" : "text-muted-foreground"
            }
          >
            {label ?? "Search or add new"}
          </span>
          <ChevronsUpDown className="text-muted-foreground size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) min-w-72 p-1"
      >
        <PeopleSearch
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

export function PeopleSearch({
  onPick,
  onAdd,
  disabled,
}: {
  onPick: (person: Person) => void;
  onAdd?: (name: string) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{
    query: string;
    people: Person[];
  } | null>(null);
  const text = query.trim();

  useEffect(() => {
    let current = true;
    const timer = setTimeout(
      () => {
        searchPeople(text)
          .then((people) => current && setFound({ query: text, people }))
          .catch(() => current && setFound({ query: text, people: [] }));
      },
      text ? 250 : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text]);

  const people = found?.people ?? [];
  const searching = found?.query !== text;

  return (
    <Command shouldFilter={false}>
      <CommandInput
        autoFocus
        value={query}
        onValueChange={setQuery}
        placeholder="Name, company or LinkedIn"
        className="outline-none!"
      />
      <CommandList>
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
          {searching ? (
            <p className="text-muted-foreground flex items-center gap-2 px-2 py-2.5 text-sm">
              <Spinner />
              Searching
            </p>
          ) : !people.length && !onAdd ? (
            <p className="text-muted-foreground px-2 py-2.5 text-sm">
              No one found
            </p>
          ) : null}
          {onAdd ? (
            <CommandItem
              value="add-new"
              onSelect={() => onAdd(text)}
              className="text-gd-green-deep min-h-11 font-semibold"
            >
              <Plus className="size-4" />
              <span className="truncate">
                {text ? `Add “${text}”` : "Add a new person"}
              </span>
            </CommandItem>
          ) : null}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}
