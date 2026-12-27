"use client";

import {
  Choose,
  DatePicker,
  FormField,
} from "@/components/admin/sales/controls";
import { TextField } from "@/components/admin/sales/person-fields";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addDays } from "@/lib/booking/schedule";
import type { NextInput, NextMode } from "@/lib/sales/result";
import type { SalesMember } from "@/lib/sales/types";

const MODES: Record<NextMode, string> = {
  step: "Next step",
  nurture: "Not now",
  lost: "Lost",
};

export const newNext = (
  ownerId: string,
  team: SalesMember[],
  today: string,
): NextInput => ({
  mode: "step",
  title: "",
  ownerId: team.some((member) => member.id === ownerId) ? ownerId : "",
  dueOn: addDays(today, 1),
  reason: "",
});

export function NextFields({
  value,
  onChange,
  team,
  today,
  placeholder = "Send the proposal",
  autoFocus,
}: {
  value: NextInput;
  onChange: (value: NextInput) => void;
  team: SalesMember[];
  today: string;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const set = (change: Partial<NextInput>) => onChange({ ...value, ...change });
  return (
    <div className="space-y-3.5">
      <Tabs
        value={value.mode}
        onValueChange={(mode) => set({ mode: mode as NextMode })}
      >
        <TabsList className="w-full">
          {Object.entries(MODES).map(([mode, label]) => (
            <TabsTrigger key={mode} value={mode}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {value.mode === "step" ? (
        <>
          <TextField
            id="next-title"
            label="What"
            value={value.title}
            onChange={(title) => set({ title })}
            placeholder={placeholder}
            maxLength={300}
            autoFocus={autoFocus}
          />
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Who">
              <Choose
                label="Who"
                value={value.ownerId}
                onChange={(ownerId) => set({ ownerId })}
                options={[
                  ...(value.ownerId ? [] : [{ value: "", label: "Pick" }]),
                  ...team.map((member) => ({
                    value: member.id,
                    label: member.name,
                  })),
                ]}
              />
            </FormField>
            <FormField label="When">
              <DatePicker
                label="When"
                value={value.dueOn}
                from={today}
                onChange={(dueOn) => set({ dueOn })}
              />
            </FormField>
          </div>
        </>
      ) : value.mode === "nurture" ? (
        <FormField label="Come back on">
          <DatePicker
            label="Come back on"
            value={value.dueOn}
            from={addDays(today, 1)}
            onChange={(dueOn) => set({ dueOn })}
          />
        </FormField>
      ) : (
        <TextField
          id="next-reason"
          label="Why"
          value={value.reason}
          onChange={(reason) => set({ reason })}
          placeholder="Optional"
          maxLength={500}
        />
      )}
    </div>
  );
}
