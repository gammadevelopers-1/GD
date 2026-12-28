import type { ClientTask } from "@/lib/clients/work";
import { dayLabel } from "@/lib/work/tasks";

export function ClientTaskRows({ tasks }: { tasks: ClientTask[] }) {
  return (
    <ul className="divide-y divide-black/[0.06]">
      {tasks.map((task) => (
        <li
          key={task.id}
          className="flex items-baseline justify-between gap-4 py-2 text-sm last:pb-0"
        >
          <span className="min-w-0 [overflow-wrap:anywhere]">{task.title}</span>
          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
            {dayLabel(task.date)}
          </span>
        </li>
      ))}
    </ul>
  );
}
