import { toast } from "sonner";

import { removeStep } from "@/app/(admin)/sales/actions";
import { shortDay } from "@/lib/sales/status";

// The lead moved on before the reminder came, so ask if it is still needed.
export function askReminder(
  reminder: { id: string; title: string; dueOn: string | null } | null,
) {
  if (!reminder) return;
  toast(
    `Keep the reminder${reminder.dueOn ? ` for ${shortDay(reminder.dueOn)}` : ""}?`,
    {
      description: reminder.title,
      duration: 15_000,
      cancel: { label: "Keep", onClick: () => {} },
      action: {
        label: "Remove",
        onClick: () => {
          removeStep(reminder.id)
            .then((answer) =>
              answer.ok
                ? toast.success("Reminder removed")
                : toast.error(answer.message),
            )
            .catch(() => toast.error("The server did not answer. Try again."));
        },
      },
    },
  );
}
