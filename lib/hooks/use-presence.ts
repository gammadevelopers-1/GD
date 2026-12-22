import { useCallback, useEffect, useRef, useState } from "react";

import type { ChatRoomId } from "@/lib/chat/messages";
import type { ChatPerson } from "@/lib/chat/people";

const HERE_MS = 30_000;
const ROOM_MS = 4000;
const TYPING_MS = 3000;

async function sayHere(room: ChatRoomId | null, typing = false) {
  const response = await fetch("/api/chat/here", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room, typing }),
  });
  return response.ok ? ((await response.json()) as ChatPerson[]) : null;
}

function useWhileVisible(run: () => void, every: number, on = true) {
  useEffect(() => {
    if (!on) return;
    const go = () => {
      if (!document.hidden) run();
    };
    go();
    const timer = window.setInterval(go, every);
    document.addEventListener("visibilitychange", go);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", go);
    };
  }, [run, every, on]);
}

export function useOnline() {
  const run = useCallback(() => void sayHere(null).catch(() => null), []);
  useWhileVisible(run, HERE_MS);
}

export function useChatPeople(
  room: ChatRoomId,
  open: boolean,
  initial: ChatPerson[],
) {
  const [people, setPeople] = useState(initial);
  const typedAt = useRef(0);
  const latest = useRef(0);

  const ask = useCallback(() => {
    const turn = ++latest.current;
    sayHere(room, Date.now() - typedAt.current < TYPING_MS + 1000)
      .then((next) => {
        if (!next?.length || turn !== latest.current) return;
        setPeople((now) =>
          JSON.stringify(now) === JSON.stringify(next) ? now : next,
        );
      })
      .catch(() => null);
  }, [room]);
  useWhileVisible(ask, ROOM_MS, open);

  const typing = useCallback(
    (on: boolean) => {
      const was = typedAt.current;
      if (on && Date.now() - was < TYPING_MS) return;
      typedAt.current = on ? Date.now() : 0;
      if (on || was) ask();
    },
    [ask],
  );
  return { people, typing };
}
