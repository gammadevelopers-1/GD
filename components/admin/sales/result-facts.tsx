import { ExternalLink } from "lucide-react";

import { RING } from "@/components/admin/sales/parts";
import { askedText, DEALS } from "@/lib/sales/result";
import { TEMPERATURE_LABEL } from "@/lib/sales/stages";
import type { Call } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

// What was filled in after a meeting.
export function ResultFacts({ call, short }: { call: Call; short?: boolean }) {
  const asked = call.asked?.length
    ? askedText(call.asked, call.askedOther)
    : "";
  const facts = [
    { label: "They need", value: call.needs },
    {
      label: "Asked for",
      value: asked
        ? `${asked[0].toUpperCase()}${asked.slice(1)}${call.sendTo ? `, to ${call.sendTo}` : ""}`
        : "",
    },
    {
      label: "Result",
      value: [
        call.kind ? DEALS[call.kind] : null,
        call.outcome ? TEMPERATURE_LABEL[call.outcome].toLowerCase() : null,
        call.resultBy ? `added by ${call.resultBy}` : null,
      ]
        .filter(Boolean)
        .join(", "),
    },
  ].filter((fact) => fact.value);
  return (
    <div className="space-y-2.5 text-[13px] leading-5">
      {call.notes ? (
        <p
          className={cn(
            "text-sm leading-5 break-words whitespace-pre-line",
            short ? "line-clamp-4" : "line-clamp-[12]",
          )}
        >
          {call.notes}
        </p>
      ) : null}
      {facts.length ? (
        <dl className="space-y-1">
          {facts.map((fact) => (
            <div key={fact.label} className="flex gap-3">
              <dt className="text-muted-foreground w-18 shrink-0">
                {fact.label}
              </dt>
              <dd className="min-w-0 break-words">{fact.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {call.videoUrl ? (
        <a
          href={call.videoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "inline-flex items-center gap-1.5 rounded font-medium underline-offset-4 hover:underline",
            RING,
          )}
        >
          <ExternalLink className="size-3.5" />
          Watch the video
        </a>
      ) : null}
    </div>
  );
}
