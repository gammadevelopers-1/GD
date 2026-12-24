import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import type { ActionResult } from "@/app/(admin)/tasks/actions";
import { toast } from "@/components/ui/sonner";

// A list that shows a change at once and saves it behind. Fresh data from the
// server waits until no save is running, so a card never jumps back.
export function useSavedList<Item>(saved: Item[]) {
  const router = useRouter();
  const [items, setItems] = useState(saved);
  const [seen, setSeen] = useState(saved);
  const [saving, setSaving] = useState(0);
  const running = useRef(0);

  if (seen !== saved) {
    setSeen(saved);
    if (!saving) setItems(saved);
  }

  async function change(
    next: (items: Item[]) => Item[],
    save: () => Promise<ActionResult>,
  ) {
    setItems(next);
    running.current += 1;
    setSaving(running.current);
    const result = await save().catch(() => null);
    running.current -= 1;
    setSaving(running.current);
    if (!result?.ok)
      toast.error(result?.error ?? "That was not saved. Check your internet.");
    if (!running.current) router.refresh();
    return Boolean(result?.ok);
  }

  return { items, change };
}
