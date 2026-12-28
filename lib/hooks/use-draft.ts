"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const TYPING_PAUSE = 1200;

// "seen" is when it was last saved, so two people cannot overwrite each other.
type Seen = { seen: string | null };
type Saved = { ok: true; data: string } | { ok: false; error: string };

// The browser can show an older copy of the page after going back.
const kept = new Map<string, Seen>();

const snapshot = (draft: Seen) => JSON.stringify({ ...draft, seen: null });
const time = (seen: string | null) => (seen ? Date.parse(seen) : 0);

export const DRAFT_STATE = {
  saved: "Saved",
  typing: "Saving...",
  saving: "Saving...",
};

// Saves what is written by itself, a moment after the typing stops.
export function useDraft<T extends Seen>(
  id: string,
  start: T,
  send: (draft: T) => Promise<Saved>,
) {
  const [first] = useState(() => {
    const mine = kept.get(id) as T | undefined;
    return mine && time(mine.seen) > time(start.seen) ? mine : start;
  });
  const now = useRef(first);
  const saved = useRef(snapshot(first));
  const sender = useRef(send);
  const timer = useRef<number | undefined>(undefined);
  const line = useRef<Promise<string>>(Promise.resolve(""));
  const [state, setState] = useState<keyof typeof DRAFT_STATE>("saved");
  const [problem, setProblem] = useState("");

  // Gives back what went wrong, or nothing. Saves go one after the other.
  const save = useCallback(() => {
    window.clearTimeout(timer.current);
    line.current = line.current.then(async () => {
      const sending = now.current;
      const words = snapshot(sending);
      if (words === saved.current) {
        setState("saved");
        return "";
      }
      setState("saving");
      const done = await sender.current(sending).catch(() => null);
      if (!done?.ok) {
        const wrong = done?.error ?? "Not saved. Check your internet.";
        setProblem(wrong);
        setState("typing");
        return wrong;
      }
      saved.current = words;
      now.current = { ...now.current, seen: done.data };
      kept.set(id, { ...sending, seen: done.data });
      setProblem("");
      setState(snapshot(now.current) === words ? "saved" : "typing");
      return "";
    });
    return line.current;
  }, [id]);

  const change = useCallback(
    (part: Partial<Omit<T, "seen">>) => {
      now.current = { ...now.current, ...part };
      if (snapshot(now.current) === saved.current) return;
      setState("typing");
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void save(), TYPING_PAUSE);
    },
    [save],
  );

  useEffect(() => {
    const leaving = (event: BeforeUnloadEvent) => {
      if (snapshot(now.current) !== saved.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", leaving);
    return () => {
      window.removeEventListener("beforeunload", leaving);
      void save();
    };
  }, [save]);

  const drop = useCallback(() => {
    window.clearTimeout(timer.current);
    saved.current = snapshot(now.current);
    kept.delete(id);
  }, [id]);

  return { first, now, state, problem, change, save, drop };
}
