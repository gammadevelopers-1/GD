"use client";

import { useLayoutEffect, useRef } from "react";

import { Input } from "@/components/ui/input";
import { typedAmount } from "@/lib/company/money";

const digitsIn = (text: string) => text.replace(/[^\d.]/g, "").length;

// Shows the commas while typing and keeps the cursor on the same digit.
export function AmountInput({
  value,
  onChange,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange"> & {
  value: string;
  onChange: (value: string) => void;
}) {
  const box = useRef<HTMLInputElement>(null);
  const before = useRef<number | null>(null);

  useLayoutEffect(() => {
    const input = box.current;
    const wanted = before.current;
    before.current = null;
    if (!input || wanted === null || document.activeElement !== input) return;
    let place = 0;
    let seen = 0;
    while (place < value.length && seen < wanted) {
      if (/[\d.]/.test(value[place])) seen += 1;
      place += 1;
    }
    input.setSelectionRange(place, place);
  }, [value]);

  return (
    <Input
      {...props}
      ref={box}
      inputMode="decimal"
      autoComplete="off"
      value={value}
      onChange={(event) => {
        const { value: typed, selectionStart } = event.target;
        before.current = digitsIn(
          typed.slice(0, selectionStart ?? typed.length),
        );
        onChange(typedAmount(typed));
      }}
    />
  );
}
