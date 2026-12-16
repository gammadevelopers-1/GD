import { toast } from "sonner";

export function showAnswer(
  done: string,
  answer: { problem: string | null; refused: string | null },
) {
  if (answer.problem) toast.warning(`${done}, not on Google Calendar`);
  else if (answer.refused) toast.warning(`${done}, no invite sent`);
  else toast.success(done);
}
