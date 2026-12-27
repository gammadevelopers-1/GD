"use client";

import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Choose } from "@/components/admin/sales/controls";
import { useGoal } from "@/components/admin/sales/nav";
import {
  filterParams,
  FOLLOWS,
  isFollow,
  NO_FILTERS,
  readFilters,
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
import { useSearchScope } from "@/lib/hooks/use-search-scope";
import type { SalesOptions } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

export function FilterBar({
  path,
  label,
  filters: saved,
  options,
  keep = {},
  withStage,
  withCampaign = true,
  warm,
  everyone,
  end,
}: {
  path: string;
  label: string;
  filters: LeadFilters;
  options: SalesOptions;
  keep?: Record<string, string>;
  withStage?: boolean;
  withCampaign?: boolean;
  // Warm leads filter on the follow up instead of the temperature.
  warm?: boolean;
  // A Super Admin can look at the leads of one person.
  everyone?: boolean;
  end?: React.ReactNode;
}) {
  const { goal, go } = useGoal(path);
  const filters = goal ? readFilters(Object.fromEntries(goal)) : saved;
  const apply = (change: Partial<LeadFilters>) => {
    const params = filterParams({
      ...filters,
      ...change,
    });
    for (const [key, value] of Object.entries(keep)) params.set(key, value);
    const text = params.toString();
    go(text ? `${path}?${text}` : path, true);
  };

  useSearchScope({
    label,
    placeholder: "Name or company",
    value: saved.search,
    busy: goal !== null,
    search: (search) => apply({ search }),
  });

  const active =
    Object.entries(filters).filter(([, value]) => Boolean(value)).length > 0;

  return (
    <section
      aria-label="Filters"
      aria-busy={goal !== null}
      className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center"
    >
      {everyone ? (
        <Choice
          label="Person"
          value={filters.owner}
          onChange={(owner) => apply({ owner })}
          options={options.team}
        />
      ) : null}
      {warm ? (
        <Choice
          label="Follow up"
          value={filters.follow}
          onChange={(value) =>
            apply({ follow: isFollow(value) ? value : null })
          }
          options={Object.entries(FOLLOWS).map(([id, name]) => ({ id, name }))}
        />
      ) : null}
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
      {filters.missed ? (
        <Choice
          label="Meeting"
          value={filters.missed}
          onChange={(value) => apply({ missed: value ? "yes" : null })}
          options={[{ id: "yes", name: "No show" }]}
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
      {warm ? null : (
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
      )}
      {active ? (
        <Button
          type="button"
          variant="ghost"
          size="lg"
          className="max-sm:justify-self-start"
          onClick={() => {
            apply(NO_FILTERS);
          }}
        >
          <X className="size-3.5" />
          Clear
        </Button>
      ) : null}
      {end ? (
        <div
          className={cn(
            "flex gap-2 sm:ml-auto",
            active ? "col-span-2" : "col-span-1",
          )}
        >
          {end}
        </div>
      ) : null}
    </section>
  );
}

export function Choice({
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
