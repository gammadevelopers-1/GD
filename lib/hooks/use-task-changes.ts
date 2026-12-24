import { useEffect, useRef, useState } from "react";

import type { WorkTask } from "@/lib/work/tasks";

type Change =
  | { kind: "add"; task: WorkTask }
  | { kind: "edit"; task: WorkTask; patch: Partial<WorkTask> }
  | { kind: "remove"; task: WorkTask };

// `after` is the list on screen when the save ended.
type Waiting = Change & { key: number; after?: WorkTask[]; number?: number };

type Saved = { ok: true; data?: unknown } | { ok: false; error: string };

let keys = 0;

// True once the list from the server has the change in it.
function arrived(change: Waiting, list: WorkTask[]) {
  if (!change.after) return false;
  if (change.after !== list) return true;
  if (change.kind === "add")
    return list.some((task) => task.number === change.number);
  const now = list.find((task) => task.id === change.task.id);
  if (!now || change.kind === "remove") return !now;
  return Object.entries(change.patch).every(
    ([field, value]) => now[field as keyof WorkTask] === value,
  );
}

function apply(list: WorkTask[], change: Waiting) {
  if (change.kind === "add") return [...list, change.task];
  if (change.kind === "remove")
    return list.filter((task) => task.id !== change.task.id);
  return list.map((task) =>
    task.id === change.task.id ? { ...task, ...change.patch } : task,
  );
}

// Shows a change at once and takes it back if the save fails. Not useOptimistic:
// that makes a click on a link wait until the save is done.
export function useTaskChanges(saved: WorkTask[]) {
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const latest = useRef(saved);
  useEffect(() => {
    latest.current = saved;
  }, [saved]);

  const open = waiting.filter((change) => !arrived(change, saved));
  if (open.length !== waiting.length) setWaiting(open);

  async function run<R extends Saved>(change: Change, save: () => Promise<R>) {
    const key = ++keys;
    setWaiting((all) => [...all, { ...change, key }]);
    const result = await save().catch(() => null);
    if (!result?.ok) {
      setWaiting((all) => all.filter((item) => item.key !== key));
      return result;
    }
    const data = result.data as { number?: number } | undefined;
    const after = latest.current;
    setWaiting((all) =>
      all.map((item) =>
        item.key === key ? { ...item, after, number: data?.number } : item,
      ),
    );
    return result;
  }

  return { tasks: open.reduce(apply, saved), run };
}
