"use client";

import { useCallback, useEffect, useState } from "react";

import type { PublicCalendar, PublicMeeting } from "@/lib/booking/types";

export type CalendarState =
  | { status: "loading" }
  | { status: "ready"; calendar: PublicCalendar }
  | { status: "not_set_up" }
  | { status: "error" };

type ApiReply = {
  ok?: boolean;
  error?: string;
  reason?: string;
  errors?: Record<string, string>;
  emailed?: boolean;
  calendar?: PublicCalendar;
  meeting?: PublicMeeting;
};

export const NETWORK_ERROR =
  "We could not reach the calendar. Check your connection and try again.";

export async function postBooking(
  path: "/api/booking" | "/api/booking/manage",
  body: Record<string, unknown>,
): Promise<ApiReply> {
  try {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const reply = (await response.json().catch(() => null)) as ApiReply | null;
    return reply ?? { ok: false, error: NETWORK_ERROR };
  } catch {
    return { ok: false, error: NETWORK_ERROR };
  }
}

async function loadCalendar(token?: string): Promise<CalendarState> {
  try {
    const response = await fetch(
      `/api/booking/calendar${token ? `?token=${token}` : ""}`,
      { cache: "no-store" },
    );
    const reply = (await response.json()) as ApiReply;
    if (reply.ok && reply.calendar)
      return { status: "ready", calendar: reply.calendar };
    return { status: reply.reason === "not_set_up" ? "not_set_up" : "error" };
  } catch {
    return { status: "error" };
  }
}

export function useCalendar(token?: string) {
  const [state, setState] = useState<CalendarState>({ status: "loading" });

  const refresh = useCallback(async () => {
    const next = await loadCalendar(token);
    setState(next);
    return next;
  }, [token]);

  useEffect(() => {
    let live = true;
    void loadCalendar(token).then((next) => {
      if (live) setState(next);
    });
    return () => {
      live = false;
    };
  }, [token]);

  return { state, refresh };
}

export function browserTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}
