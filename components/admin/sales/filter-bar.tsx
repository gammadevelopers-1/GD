"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Choose } from "@/components/admin/sales/controls";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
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
      <InputGroup className="col-span-2 h-9 sm:w-56">
        <InputGroupAddon>
          <Search />
        </InputGroupAddon>
        <InputGroupInput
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
        />
      </InputGroup>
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
      {active ? (
        <Button
          type="button"
          variant="ghost"
          size="lg"
          onClick={() => {
            if (timer.current) clearTimeout(timer.current);
            setSearch("");
            apply(NO_FILTERS);
          }}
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
    <Choose
      label={label}
      className="sm:w-auto"
      value={value ?? ""}
      onChange={(next) => onChange(next || null)}
      options={[
        { value: "", label: `${label}: All` },
        ...options.map((option) => ({ value: option.id, label: option.name })),
      ]}
    />
  );
}
