"use client";

import { useCallback, useEffect, useRef } from "react";

import { hiringEmail, type EmailBooking } from "@/lib/hiring/email";
import type { EmailText } from "@/lib/hiring/fields";
import { cn } from "@/lib/utils";

// The email as the candidate sees it. Written into the frame, not loaded, so
// it keeps its place while someone types.
export function EmailPreview({
  text,
  booking,
  className,
}: {
  text: EmailText;
  booking: EmailBooking;
  className?: string;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const draw = useCallback(() => {
    const page = frame.current?.contentDocument?.documentElement;
    if (!page) return;
    const { origin } = window.location;
    const { html } = hiringEmail(text, booking, {
      origin,
      link: `${origin}/interview/example`,
    });
    // Links in the preview do nothing.
    page.innerHTML = html.replace("<head>", '<head><base target="_blank">');
  }, [text, booking]);
  useEffect(draw, [draw]);
  return (
    <iframe
      ref={frame}
      title="Preview of the email"
      sandbox="allow-same-origin"
      onLoad={draw}
      className={cn("border-border w-full rounded-xl border", className)}
    />
  );
}
