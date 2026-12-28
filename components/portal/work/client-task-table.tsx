import { PersonName, PriorityMark } from "@/components/admin/work/pickers";
import { PANEL, TONE_SOFT } from "@/lib/admin-ui";
import type { ClientTask } from "@/lib/clients/work";
import { cn } from "@/lib/utils";
import {
  dayLabel,
  TASK_STATUS_LABEL,
  TASK_STATUS_TONE,
  weekLabel,
} from "@/lib/work/tasks";

const HEAD = "px-3 py-3 font-medium";

// The team's task table, only to read.
export function ClientTaskTable({ tasks }: { tasks: ClientTask[] }) {
  return (
    <div className={cn(PANEL, "overflow-hidden bg-white")}>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-black/[0.07] font-mono text-[9px] tracking-[0.16em] text-black/55 uppercase">
            <th className="w-20 py-3 pr-3 pl-4 font-medium">#</th>
            <th className={HEAD}>Title</th>
            <th className={cn(HEAD, "max-md:hidden")}>Person</th>
            <th className={cn(HEAD, "max-lg:hidden")}>Priority</th>
            <th className={cn(HEAD, "max-md:hidden")}>Date</th>
            <th className={cn(HEAD, "max-lg:hidden")}>Week</th>
            <th className="py-3 pr-4 pl-3 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => (
            <tr
              key={task.id}
              className="border-b border-black/[0.05] last:border-0"
            >
              <td className="py-3 pr-3 pl-4 font-mono text-xs whitespace-nowrap text-black/55">
                {task.code}
              </td>
              <td className="px-3 py-3">
                <span className="text-foreground font-medium [overflow-wrap:anywhere]">
                  {task.title}
                </span>
                <span className="text-muted-foreground mt-0.5 block text-[13px] md:hidden">
                  {[task.personName, dayLabel(task.date)]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </td>
              <td className="px-3 py-3 whitespace-nowrap text-black/70 max-md:hidden">
                {task.personName ? (
                  <PersonName
                    person={{
                      id: task.personName,
                      name: task.personName,
                      profileId: task.personName,
                      photo: task.photo,
                    }}
                  />
                ) : (
                  <span className="text-black/55">No one</span>
                )}
              </td>
              <td className="px-3 py-3 text-black/70 max-lg:hidden">
                <PriorityMark priority={task.priority} />
              </td>
              <td className="px-3 py-3 whitespace-nowrap text-black/70 max-md:hidden">
                {dayLabel(task.date)}
              </td>
              <td className="px-3 py-3 font-mono text-xs whitespace-nowrap text-black/55 max-lg:hidden">
                {weekLabel(task.date)}
              </td>
              <td className="py-3 pr-4 pl-3">
                <span
                  className={cn(
                    "inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
                    TONE_SOFT[TASK_STATUS_TONE[task.status]],
                  )}
                >
                  {TASK_STATUS_LABEL[task.status]}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
