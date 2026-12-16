"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Search, X } from "lucide-react";

import { FormSelect } from "@/components/common/form-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  filterParams,
  NO_FILTERS,
  type LeadFilters,
} from "@/lib/sales/filters";
import {
  isStage,
  isTemperature,
  STAGE_LABEL,
  STAGES,
  TEMPERATURE_LABEL,
  TEMPERATURES,
} from "@/lib/sales/stages";
import type { SalesOptions } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const SEARCH_DELAY = 300;

export function FilterBar({
  path,
  filters,
  options,
  keep = {},
  withStage,
  withCampaign = true,
  end,
}: {
  path: string;
  filters: LeadFilters;
  options: SalesOptions;
  keep?: Record<string, string>;
  withStage?: boolean;
  withCampaign?: boolean;
  end?: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [search, setSearch] = useState(filters.search);
  const [seen, setSeen] = useState(filters.search);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (filters.search !== seen) {
    setSeen(filters.search);
    setSearch(filters.search);
  }

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const apply = (change: Partial<LeadFilters>) => {
    const params = filterParams({
      ...filters,
      search: search.trim(),
      ...change,
    });
    for (const [key, value] of Object.entries(keep)) params.set(key, value);
    const text = params.toString();
    start(() =>
      router.replace(text ? `${path}?${text}` : path, { scroll: false }),
    );
  };

  const active =
    Object.entries(filters).filter(([, value]) => Boolean(value)).length > 0;

  return (
    <section
      aria-label="Filters"
      aria-busy={pending}
      className={cn(
        "mb-4 grid grid-cols-2 gap-2 transition-opacity sm:flex sm:flex-wrap sm:items-center",
        pending && "opacity-60",
      )}
    >
      <div className="relative col-span-2 sm:w-56">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-black/40" />
        <Input
          variant="admin"
          type="search"
          value={search}
          maxLength={80}
          onChange={(event) => {
            const text = event.target.value;
            setSearch(text);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(
              () => apply({ search: text.trim() }),
              SEARCH_DELAY,
            );
          }}
          placeholder="Name or company"
          aria-label="Search leads"
          className="h-9 pl-8.5 text-[13px]"
        />
      </div>
      {withStage ? (
        <Choice
          label="Stage"
          value={filters.stage}
          onChange={(value) => apply({ stage: isStage(value) ? value : null })}
          options={STAGES.map((stage) => ({
            id: stage,
            name: STAGE_LABEL[stage],
          }))}
        />
      ) : null}
      <Choice
        label="Profile"
        value={filters.profile}
        onChange={(profile) => apply({ profile })}
        options={options.profiles}
      />
      {withCampaign ? (
        <Choice
          label="Campaign"
          value={filters.campaign}
          onChange={(campaign) => apply({ campaign })}
          options={options.campaigns}
        />
      ) : null}
      <Choice
        label="Temperature"
        value={filters.temperature}
        onChange={(value) =>
          apply({ temperature: isTemperature(value) ? value : null })
        }
        options={TEMPERATURES.map((value) => ({
          id: value,
          name: TEMPERATURE_LABEL[value],
        }))}
      />
      <Choice
        label="Owner"
        value={filters.owner}
        onChange={(owner) => apply({ owner })}
        options={options.team}
      />
      <Button
        type="button"
        variant="bare"
        size="none"
        aria-pressed={filters.overdue}
        onClick={() => apply({ overdue: !filters.overdue })}
        className={cn(
          "focus-visible:ring-gd-green/40 h-9 rounded-full border px-3.5 text-[12.5px]! transition duration-150 focus-visible:ring-2",
          filters.overdue
            ? "border-red-700/30 bg-red-600/15 font-semibold! text-red-800"
            : "border-black/10 bg-white text-black/65 hover:border-black/25 hover:text-black",
        )}
      >
        Overdue
      </Button>
      {active ? (
        <Button
          type="button"
          variant="admin-ghost"
          size="admin"
          onClick={() => {
            if (timer.current) clearTimeout(timer.current);
            setSearch("");
            apply(NO_FILTERS);
          }}
          className="text-[13px]! font-medium!"
        >
          <X className="size-3.5" />
          Clear
        </Button>
      ) : null}
      {end ? (
        <div className="col-span-2 flex gap-2 sm:ml-auto">{end}</div>
      ) : null}
    </section>
  );
}

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | null;
  options: { id: string; name: string }[];
  onChange: (value: string | null) => void;
}) {
  return (
    <FormSelect
      ariaLabel={label}
      value={value ?? ""}
      onValueChange={(next) => onChange(next || null)}
      triggerClassName={cn(
        "h-9! w-full gap-1.5 rounded-full px-3.5 text-[12.5px]! sm:w-auto",
        value
          ? "border-gd-green-edge/40 bg-gd-green/10 font-semibold! text-black"
          : "border-black/10 bg-white text-black/65",
      )}
      options={[
        { value: "", label: `${label}: All` },
        ...options.map((option) => ({ value: option.id, label: option.name })),
      ]}
    />
  );
}
