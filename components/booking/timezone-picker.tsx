"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Globe } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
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
import { formatTime, zoneCity, zoneOffset } from "@/lib/booking/schedule";
import { COMMON_ZONES, otherZones } from "@/lib/booking/zones";
import { cn } from "@/lib/utils";

export function TimezonePicker({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (timezone: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="bare"
          size="none"
          aria-label={`Time zone: ${zoneCity(value)}. Change it`}
          className={cn(
            "border-line text-ink hover:border-line-strong h-11 justify-between gap-2 rounded-[12px] border bg-white px-3.5",
            className,
          )}
        >
          <Globe className="text-green-ink size-4" />
          <span className="truncate text-[14px] font-medium">
            {zoneCity(value)}
          </span>
          <span className="text-dim font-mono text-[11px] font-normal tabular-nums">
            {zoneOffset(new Date(), value)}
          </span>
          <ChevronDown className="text-dim ml-auto size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(340px,calc(100vw-2.5rem))] rounded-[14px] p-1"
      >
        {open ? (
          <ZoneList
            value={value}
            onPick={(zone) => {
              onChange(zone);
              setOpen(false);
            }}
          />
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function ZoneList({
  value,
  onPick,
}: {
  value: string;
  onPick: (timezone: string) => void;
}) {
  const [now] = useState(() => new Date());
  const rest = useMemo(() => otherZones(value), [value]);

  const item = (id: string, name: string, search: string) => (
    <CommandItem
      key={id}
      value={`${name} ${id.replace(/[/_]/g, " ")} ${search} ${zoneOffset(now, id)}`}
      data-checked={id === value}
      onSelect={() => onPick(id)}
      className="min-h-10"
    >
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <span className="text-dim font-mono text-[11px] tabular-nums">
        {formatTime(now, id)}
      </span>
    </CommandItem>
  );

  return (
    <Command>
      <CommandInput
        placeholder="Search city or country"
        className="outline-none!"
      />
      <CommandList className="max-h-[300px]">
        <CommandEmpty>No time zone found.</CommandEmpty>
        {COMMON_ZONES.map((group) => (
          <CommandGroup key={group.label} heading={group.label}>
            {group.zones.map((zone) => item(zone.id, zone.name, zone.search))}
          </CommandGroup>
        ))}
        <CommandGroup heading="Everywhere else">
          {rest.map((id) => item(id, zoneCity(id), ""))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}
