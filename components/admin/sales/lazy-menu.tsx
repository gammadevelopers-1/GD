"use client";

import { useEffect, useState } from "react";
import { Slot } from "radix-ui";

import {
  DropdownMenu,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// A list holds hundreds of these, so the menu is only built once someone goes near it.
export function LazyMenu({
  button,
  children,
}: {
  button: React.ReactElement;
  children: React.ReactNode;
}) {
  const [built, setBuilt] = useState<"no" | "near" | "open" | "keys">("no");
  useEffect(() => {
    if (built !== "keys") return;
    const frame = requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(
          '[role="menu"][data-state="open"] [role="menuitem"]',
        )
        ?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [built]);

  if (built === "no")
    return (
      <Slot.Root
        aria-haspopup="menu"
        aria-expanded={false}
        data-state="closed"
        onPointerEnter={(event: React.PointerEvent) => {
          if (
            event.pointerType === "mouse" &&
            document.activeElement !== event.currentTarget
          )
            setBuilt("near");
        }}
        onClick={(event: React.MouseEvent) =>
          setBuilt(event.detail ? "open" : "keys")
        }
        onKeyDown={(event: React.KeyboardEvent) => {
          if (event.key !== "ArrowDown") return;
          event.preventDefault();
          setBuilt("keys");
        }}
      >
        {button}
      </Slot.Root>
    );
  return (
    <DropdownMenu defaultOpen={built !== "near"}>
      <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>
      {children}
    </DropdownMenu>
  );
}
