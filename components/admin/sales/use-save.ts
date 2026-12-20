"use client";

import { useCallback, useState, useTransition } from "react";
import { toast } from "sonner";

import type { SalesResult } from "@/data/sales";

export type SaveProblem = { message: string; existingId?: string };

export function useSave() {
  const [pending, start] = useTransition();
  const [problem, setProblem] = useState<SaveProblem | null>(null);

  const save = useCallback(
    <T>(
      work: () => Promise<SalesResult<T>>,
      options: {
        notice?: string;
        soon?: () => void;
        done?: (data: T) => void;
        loud?: boolean;
      } = {},
    ) => {
      setProblem(null);
      start(async () => {
        options.soon?.();
        try {
          const result = await work();
          if (!result.ok) {
            setProblem(result);
            if (options.loud) toast.error(result.message);
            return;
          }
          if (options.notice) toast.success(options.notice);
          options.done?.(result.data);
        } catch {
          const message = "The server did not answer. Try again.";
          setProblem({ message });
          if (options.loud) toast.error(message);
        }
      });
    },
    [],
  );

  return { pending, problem, setProblem, save };
}
