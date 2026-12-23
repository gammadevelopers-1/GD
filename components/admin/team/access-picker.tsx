"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  GIVEN_TABS,
  type Tab,
  type TabAccess,
  type TabLevel,
} from "@/lib/team/tabs";
import { cn } from "@/lib/utils";

const MAIN = GIVEN_TABS.filter((tab) => !tab.group);
const GROUPS = [...new Set(GIVEN_TABS.flatMap((tab) => tab.group ?? []))];

export function AccessPicker({
  access,
  onChange,
}: {
  access: TabAccess;
  onChange: (access: TabAccess) => void;
}) {
  const set = (tabs: Tab[], level: TabLevel | null) => {
    const next = { ...access };
    for (const { key } of tabs)
      if (level) next[key] = level;
      else delete next[key];
    onChange(next);
  };
  const row = (tab: Tab) => (
    <TabRow
      key={tab.key}
      tab={tab}
      level={access[tab.key] ?? null}
      onLevel={(level) => set([tab], level)}
    />
  );

  return (
    <div className="bg-muted rounded-2xl p-2">
      <ul className="space-y-0.5">{MAIN.map(row)}</ul>
      {GROUPS.map((group) => {
        const tabs = GIVEN_TABS.filter((tab) => tab.group === group);
        const on = tabs.filter((tab) => access[tab.key]).length;
        return (
          <section
            key={group}
            className="mt-2 border-t border-black/[0.07] pt-2"
          >
            <label className="flex h-10 items-center gap-3 px-2.5 text-xs md:h-8">
              <Checkbox
                aria-label={`All ${group} tabs`}
                checked={
                  on === tabs.length ? true : on ? "indeterminate" : false
                }
                onCheckedChange={() => {
                  if (on === tabs.length) return set(tabs, null);
                  set(
                    tabs.filter((tab) => !access[tab.key]),
                    "read",
                  );
                }}
              />
              {group}
            </label>
            <ul className="space-y-0.5">{tabs.map(row)}</ul>
          </section>
        );
      })}
    </div>
  );
}

function TabRow({
  tab,
  level,
  onLevel,
}: {
  tab: Tab;
  level: TabLevel | null;
  onLevel: (level: TabLevel | null) => void;
}) {
  const Icon = tab.icon;
  return (
    <li
      className={cn(
        "flex min-h-11 items-center gap-2 rounded-lg pr-1.5 transition-colors duration-150 md:min-h-9",
        level ? "bg-gd-green/14" : "hover:bg-black/[0.04]",
      )}
    >
      <label
        className={cn(
          "flex min-w-0 flex-1 cursor-pointer items-center gap-3 self-stretch pl-2.5 text-[13px] font-medium",
          level ? "text-gd-green-ink" : "text-foreground",
        )}
      >
        <Checkbox
          checked={level !== null}
          onCheckedChange={(on) => onLevel(on ? "read" : null)}
        />
        <Icon className="size-4 shrink-0" />
        <span className="truncate">{tab.label}</span>
      </label>
      {level ? (
        <ToggleGroup
          type="single"
          aria-label={`${tab.label} access`}
          value={level}
          onValueChange={(next) => {
            if (next) onLevel(next as TabLevel);
          }}
          className="bg-popover gap-0.5 rounded-lg p-0.5"
        >
          {(["read", "write"] as const).map((item) => (
            <ToggleGroupItem
              key={item}
              value={item}
              className="text-muted-foreground data-[state=on]:bg-gd-green/20 data-[state=on]:text-gd-green-ink h-8 rounded-md px-3 text-xs capitalize md:h-6"
            >
              {item}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      ) : null}
    </li>
  );
}
