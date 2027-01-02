"use client";

import { Plus } from "lucide-react";

import { SortableList, SortableRow } from "@/components/admin/hiring/sortable";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { QUESTIONS_MAX, type ApplyQuestion } from "@/lib/hiring/fields";

// The questions a campaign asks on its apply form.
export function ApplyQuestions({
  items,
  onChange,
}: {
  items: ApplyQuestion[];
  onChange: (items: ApplyQuestion[]) => void;
}) {
  const change = (id: string, patch: Partial<ApplyQuestion>) =>
    onChange(
      items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  const add = () => {
    if (items.length < QUESTIONS_MAX)
      onChange([
        ...items,
        { id: crypto.randomUUID(), text: "", required: true },
      ]);
  };

  return (
    <div>
      <SortableList id="apply-questions" items={items} onMove={onChange}>
        {(item, index) => (
          <SortableRow
            key={item.id}
            id={item.id}
            number={index + 1}
            onRemove={() => onChange(items.filter((row) => row.id !== item.id))}
          >
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 sm:flex-nowrap">
              <Textarea
                rows={1}
                aria-label={`Question ${index + 1}`}
                value={item.text}
                onChange={(event) =>
                  change(item.id, { text: event.target.value })
                }
                // Enter goes on to the next question, like a list.
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  if (item.text.trim()) add();
                }}
                placeholder="Question"
                maxLength={500}
                autoFocus={!item.text}
                className="bg-background min-h-9 basis-full resize-none py-1.5 sm:basis-auto md:min-h-8 md:py-1"
              />
              <label className="text-muted-foreground has-data-[state=checked]:text-foreground inline-flex shrink-0 cursor-pointer items-center gap-2 text-[13px] leading-5">
                <Switch
                  size="sm"
                  checked={item.required}
                  onCheckedChange={(required) => change(item.id, { required })}
                  aria-label={`Question ${index + 1} is required`}
                />
                Required
              </label>
            </div>
          </SortableRow>
        )}
      </SortableList>
      {items.length < QUESTIONS_MAX ? (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className={items.length ? "mt-2" : undefined}
          onClick={add}
        >
          <Plus data-icon="inline-start" />
          Add question
        </Button>
      ) : null}
    </div>
  );
}
