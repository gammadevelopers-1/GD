"use client";

import { useRef } from "react";

type Picked = ReadonlySet<string>;
type Sweep = {
  anchor: number;
  cursor: number;
  on: boolean;
  base: Picked | null;
};

export function useRangePick(
  ids: readonly string[],
  picked: Picked,
  setPicked: (next: Picked) => void,
) {
  const anchor = useRef<string | null>(null);
  const sweep = useRef<Sweep | null>(null);
  const boxes = useRef<(HTMLButtonElement | null)[]>([]);

  const fill = (base: Picked, from: number, to: number, on: boolean) => {
    const next = new Set(base);
    for (let at = Math.min(from, to); at <= Math.max(from, to); at += 1)
      if (on) next.add(ids[at]);
      else next.delete(ids[at]);
    setPicked(next);
  };

  const pick = (index: number, shift: boolean) => {
    const on = !picked.has(ids[index]);
    const first = shift && anchor.current ? ids.indexOf(anchor.current) : -1;
    const from = first < 0 ? index : first;
    fill(picked, from, index, on);
    anchor.current = ids[index];
    sweep.current = { anchor: index, cursor: index, on, base: null };
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const from = boxes.current.findIndex(
      (box) => box && box === document.activeElement,
    );
    if (from < 0 || from >= ids.length) return;
    event.preventDefault();
    const to = Math.min(
      ids.length - 1,
      Math.max(0, from + (event.key === "ArrowDown" ? 1 : -1)),
    );
    boxes.current[to]?.focus();
    if (!event.shiftKey) {
      sweep.current = null;
      return;
    }
    const now =
      sweep.current && sweep.current.cursor === from
        ? sweep.current
        : {
            anchor: from,
            cursor: from,
            on: !picked.has(ids[from]),
            base: picked,
          };
    const base = now.base ?? picked;
    sweep.current = { ...now, cursor: to, base };
    fill(base, now.anchor, to, now.on);
    anchor.current = ids[to];
  };

  const setBox = (index: number, element: HTMLButtonElement | null) => {
    boxes.current[index] = element;
  };

  const box = (index: number) => ({
    ref: (element: HTMLButtonElement | null) => setBox(index, element),
    onMouseDown: (event: React.MouseEvent) => {
      if (event.shiftKey) event.preventDefault();
    },
    onClick: (event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      pick(index, event.shiftKey);
    },
  });

  const row = (index: number) => ({
    onMouseDown: (event: React.MouseEvent) => {
      if (event.shiftKey) event.preventDefault();
    },
    onClick: (event: React.MouseEvent) => pick(index, event.shiftKey),
  });

  return { box, row, pick, setBox, onKeyDown };
}
