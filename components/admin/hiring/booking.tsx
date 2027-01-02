"use client";

import { useState } from "react";
import { Link2, Video, X } from "lucide-react";

import {
  cancelInterview,
  interviewLink,
} from "@/app/(admin)/hiring/booking-actions";
import { copyText } from "@/components/admin/hiring/parts";
import { RowActions } from "@/components/admin/row-actions";
import { ConfirmDialog } from "@/components/admin/sales/controls";
import { ToneBadge } from "@/components/admin/sales/parts";
import { useSave } from "@/components/admin/sales/use-save";
import type { ApplicationRow, BookingRow } from "@/data/hiring";
import {
  formatDateKey,
  formatRange,
  formatShortDay,
} from "@/lib/booking/schedule";

// An open invite or a booked interview: the ones still going.
export const activeBooking = (row: Pick<ApplicationRow, "bookings">) =>
  row.bookings.find((item) => item.status !== "cancelled") ?? null;

export const shortDate = (value: string) =>
  formatDateKey(value.slice(0, 10), { day: "numeric", month: "short" });

export const bookingTime = (item: BookingRow) =>
  item.startsAt && item.endsAt
    ? formatRange(
        { startsAt: item.startsAt, endsAt: item.endsAt },
        item.timezone,
      )
    : "";

export const bookingWhen = (item: BookingRow) =>
  item.startsAt
    ? `${formatShortDay(item.startsAt, item.timezone)}, ${bookingTime(item)}`
    : "";

// The small tag on an applicant's row.
export function BookingTag({ row }: { row: ApplicationRow }) {
  const item = activeBooking(row);
  if (!item || row.interviews.length) return null;
  return item.status === "booked" && item.startsAt ? (
    <ToneBadge tone="ok">
      {formatShortDay(item.startsAt, item.timezone)}
    </ToneBadge>
  ) : (
    <ToneBadge tone="muted">Invited</ToneBadge>
  );
}

export function BookingActions({
  item,
  name,
  may,
  over = false,
}: {
  item: BookingRow;
  // The candidate's.
  name: string;
  // May invite and cancel.
  may: boolean;
  // Already held: nothing left to join or cancel.
  over?: boolean;
}) {
  const { pending, save } = useSave();
  const [asking, setAsking] = useState(false);
  const booked = item.status === "booked";
  return (
    <>
      <RowActions
        name={name}
        keep={booked ? 1 : 0}
        busy={pending}
        className="relative z-10 justify-end"
        actions={[
          ...(booked && item.meetUrl && !over
            ? [
                {
                  label: "Join Google Meet",
                  icon: Video,
                  href: item.meetUrl,
                  opens: "outside" as const,
                },
              ]
            : []),
          ...(may && !over
            ? [
                {
                  label: "Copy their booking link",
                  icon: Link2,
                  run: () =>
                    save(() => interviewLink(item.id), {
                      loud: true,
                      done: (link) =>
                        void copyText(
                          link,
                          "Link copied. They pick or change the time with it.",
                        ),
                    }),
                },
                {
                  label: booked ? "Cancel interview" : "Cancel invite",
                  icon: X,
                  danger: true,
                  run: () => setAsking(true),
                },
              ]
            : []),
        ]}
      />
      <ConfirmDialog
        open={asking}
        onClose={() => setAsking(false)}
        question={
          booked ? `Cancel ${name}'s interview?` : `Cancel ${name}'s invite?`
        }
        note={
          booked
            ? "It comes off the calendar and they get an email saying it is cancelled."
            : "Their link stops working and they get an email saying so."
        }
        confirm={booked ? "Cancel interview" : "Cancel invite"}
        cancel="Keep it"
        pending={pending}
        onConfirm={() =>
          save(() => cancelInterview(item.id), {
            notice: "Cancelled",
            loud: true,
            done: () => setAsking(false),
          })
        }
      />
    </>
  );
}
