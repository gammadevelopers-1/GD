"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";

import { saveFollowDays } from "@/app/(admin)/sales/actions";
import { Nothing, Problem } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FOCUS_RING } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

export function FollowDays({ days }: { days: number[] }) {
  const [list, setList] = useState(days);
  const [draft, setDraft] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const { pending, problem, save } = useSave();
  const changed = list.join() !== days.join();

  const add = () => {
    if (!draft.trim()) return;
    const day = Number(draft);
    if (!Number.isInteger(day) || day < 1 || day > 365)
      return setWrong("Use a day from 1 to 365.");
    if (list.includes(day)) return setWrong("That day is already here.");
    if (list.length >= 12) return setWrong("Up to 12 follow ups.");
    setList([...list, day].sort((a, b) => a - b));
    setDraft("");
    setWrong(null);
  };

  return (
    <Card className="bg-gd-panel border-black/[0.07] py-0 shadow-none">
      <CardContent className="p-5">
        <h2 className="mb-4 font-mono text-[9px] tracking-[0.16em] text-black/35 uppercase">
          Follow up days
        </h2>

        {list.length ? (
          <ul className="mb-4 flex flex-wrap gap-2">
            {list.map((day) => (
              <li
                key={day}
                className="flex items-center gap-1 rounded-full border border-black/[0.09] bg-white py-1 pr-1 pl-3 text-[12.5px] tabular-nums"
              >
                Day {day}
                <Button
                  type="button"
                  variant="bare"
                  size="none"
                  aria-label={`Remove day ${day}`}
                  onClick={() => setList(list.filter((item) => item !== day))}
                  className={cn(
                    "size-6 rounded-full text-black/40 hover:bg-black/[0.06] hover:text-black",
                    FOCUS_RING,
                  )}
                >
                  <X className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mb-4">
            <Nothing>No follow ups are planned.</Nothing>
          </div>
        )}

        <form
          className="flex max-w-56 gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <Input
            type="number"
            min={1}
            max={365}
            variant="admin"
            aria-label="Day to add"
            placeholder="Day"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setWrong(null);
            }}
            className="tabular-nums"
          />
          <Button
            type="submit"
            variant="admin-secondary"
            size="admin"
            className="shrink-0 text-[13px]"
          >
            <Plus className="size-3.5" />
            Add
          </Button>
        </form>
        {wrong ? <Problem className="mt-2">{wrong}</Problem> : null}
        {problem ? <Problem className="mt-2">{problem.message}</Problem> : null}

        {changed ? (
          <div className="mt-5 flex gap-2 border-t border-black/[0.07] pt-4">
            <Button
              type="button"
              variant="admin-cta"
              size="admin"
              data-button-fill
              disabled={pending}
              onClick={() =>
                save(() => saveFollowDays(list), {
                  notice: "Follow up days saved",
                })
              }
              className="text-[13px]"
            >
              <span className="button-fill-fx__label">Save</span>
            </Button>
            <Button
              type="button"
              variant="admin-ghost"
              size="admin"
              onClick={() => {
                setList(days);
                setWrong(null);
              }}
              className="text-[13px]"
            >
              Undo
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
