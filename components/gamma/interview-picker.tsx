"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Check, Video } from "lucide-react";

import { dayKey, formatDateKey, formatTime } from "@/lib/booking/schedule";
import { cn } from "@/lib/utils";

const SOFT_BUTTON =
  "text-dark-head border-dark-line-strong hover:border-brand/50 inline-flex h-11 items-center justify-center rounded-[12px] border px-4 text-[14px] font-medium transition-colors duration-200";
const MAIN_BUTTON =
  "bg-brand text-ink hover:bg-brand-hover inline-flex h-11 w-full items-center justify-center gap-2 rounded-[12px] px-5 text-[14.5px] font-semibold transition-colors duration-200 disabled:opacity-60";

export function InterviewPicker({
  token,
  timezone,
  zone,
  durationMinutes,
  slots,
  unavailable,
  booked,
}: {
  token: string;
  timezone: string;
  zone: string;
  durationMinutes: number;
  slots: string[];
  unavailable: boolean;
  booked: { when: string; meetUrl: string | null } | null;
}) {
  const router = useRouter();
  const [changing, setChanging] = useState(false);
  const [asking, setAsking] = useState(false);
  const [posting, setPosting] = useState(false);
  // The page reloads its booking after a change; until the new one is in,
  // the old time must not flash back.
  const [refreshing, startRefresh] = useTransition();
  const sending = posting || refreshing;
  const [error, setError] = useState("");

  const days = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const at of slots) {
      const key = dayKey(at, timezone);
      map.set(key, [...(map.get(key) ?? []), at]);
    }
    return [...map.entries()];
  }, [slots, timezone]);
  const [chosenDay, setDay] = useState("");
  const [picked, setPicked] = useState("");
  // After a refresh the chosen day may have no times left: fall back to the first.
  const day = days.some(([key]) => key === chosenDay)
    ? chosenDay
    : (days[0]?.[0] ?? "");
  const times = days.find(([key]) => key === day)?.[1] ?? [];

  async function send(body: Record<string, string>) {
    setPosting(true);
    setError("");
    try {
      const response = await fetch("/api/hiring/interview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, ...body }),
      });
      const result = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!response.ok || !result?.ok) {
        setError(result?.error || "That did not go through. Try again.");
        router.refresh();
        return false;
      }
      startRefresh(() => {
        setChanging(false);
        setAsking(false);
        setPicked("");
        router.refresh();
      });
      return true;
    } catch {
      setError("That did not go through. Check your internet and try again.");
      return false;
    } finally {
      setPosting(false);
    }
  }

  if (booked && !changing)
    return (
      <div>
        <span
          aria-hidden
          className="bg-brand/12 text-brand grid size-11 place-items-center rounded-full"
        >
          <Check className="size-5" strokeWidth={2.2} />
        </span>
        <h2 className="text-dark-head mt-4 text-[21px] leading-7 font-semibold tracking-[-0.02em]">
          You are booked
        </h2>
        <p className="text-dark-body mt-2 text-[15px] leading-6">{booked.when}</p>
        <p className="text-dim-dark mt-2 text-[13.5px] leading-5">
          The invite with the Meet link is in your email and calendar.
        </p>
        {booked.meetUrl ? (
          <a
            href={booked.meetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(MAIN_BUTTON, "mt-5")}
          >
            <Video className="size-4" aria-hidden />
            Join on Google Meet
          </a>
        ) : null}
        {asking ? (
          <div className="border-dark-line mt-5 rounded-[12px] border p-4">
            <p className="text-dark-head text-[14px] font-medium">
              Cancel this interview?
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={sending}
                onClick={() => send({ action: "cancel" })}
                className={cn(SOFT_BUTTON, "hover:border-[#fb923c]")}
              >
                {sending ? "Cancelling..." : "Yes, cancel it"}
              </button>
              <button
                type="button"
                onClick={() => setAsking(false)}
                className={SOFT_BUTTON}
              >
                Keep it
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setChanging(true)}
              className={SOFT_BUTTON}
            >
              Pick another time
            </button>
            <button
              type="button"
              onClick={() => setAsking(true)}
              className={SOFT_BUTTON}
            >
              Cancel interview
            </button>
          </div>
        )}
        {error ? <p className="mt-3 text-[13.5px] text-[#fb923c]">{error}</p> : null}
      </div>
    );

  return (
    <div>
      <h2 className="text-dark-head text-[19px] leading-6 font-semibold tracking-[-0.02em]">
        {changing ? "Pick another time" : "Pick a time"}
      </h2>
      <p className="text-dim-dark mt-1 text-[13.5px] leading-5">
        {durationMinutes} minutes. Times in {zone}.
      </p>

      {unavailable ? (
        <p className="text-dark-body mt-5 text-[14px] leading-[1.6]">
          The times cannot be shown right now. Try again in a few minutes.
        </p>
      ) : !days.length ? (
        <p className="text-dark-body mt-5 text-[14px] leading-[1.6]">
          There are no free times left on these days. Reply to our email and we
          will find another time.
        </p>
      ) : (
        <>
          <div
            role="radiogroup"
            aria-label="Day"
            className="mt-5 -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]"
          >
            {days.map(([key]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={key === day}
                onClick={() => {
                  setDay(key);
                  setPicked("");
                }}
                className={cn(
                  "shrink-0 rounded-[10px] border px-3 py-2 text-left transition-colors duration-200",
                  key === day
                    ? "border-brand/70 bg-brand/[0.08]"
                    : "border-dark-line hover:border-dark-line-strong",
                )}
              >
                <span className="text-dim-dark block text-[11.5px] font-medium uppercase">
                  {formatDateKey(key, { weekday: "short" })}
                </span>
                <span className="text-dark-head block text-[14px] font-medium">
                  {formatDateKey(key, { day: "numeric", month: "short" })}
                </span>
              </button>
            ))}
          </div>

          <div
            role="radiogroup"
            aria-label="Time"
            className="mt-4 grid max-h-[40dvh] grid-cols-3 gap-2 overflow-y-auto [scrollbar-width:thin]"
          >
            {times.map((at) => (
              <button
                key={at}
                type="button"
                role="radio"
                aria-checked={at === picked}
                onClick={() => setPicked(at)}
                className={cn(
                  "h-10 rounded-[10px] border text-[14px] font-medium transition-colors duration-200",
                  at === picked
                    ? "border-brand bg-brand text-ink"
                    : "border-dark-line text-dark-head hover:border-brand/50",
                )}
              >
                {formatTime(at, timezone)}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={!picked || sending}
            onClick={() => send({ action: "book", startsAt: picked })}
            className={cn(MAIN_BUTTON, "mt-5")}
          >
            {sending
              ? "Booking..."
              : picked
                ? `Book ${formatDateKey(day, { weekday: "short", day: "numeric", month: "short" })}, ${formatTime(picked, timezone)}`
                : "Pick a time above"}
          </button>
        </>
      )}

      {changing ? (
        <button
          type="button"
          onClick={() => setChanging(false)}
          className="text-dim-dark hover:text-dark-head mt-3 text-[13.5px] underline-offset-4 hover:underline"
        >
          Keep my current time
        </button>
      ) : null}
      {error ? <p className="mt-3 text-[13.5px] text-[#fb923c]">{error}</p> : null}
    </div>
  );
}
