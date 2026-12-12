import "server-only";

import { logMeetingEmail } from "@/data/booking";
import {
  buildGuestEmail,
  buildHostEmail,
  manageUrl,
  type BuiltEmail,
  type MeetingEmailContext,
} from "@/lib/booking/email";
import { buildInvite } from "@/lib/booking/invite";
import type { MeetingActor, MeetingEmailKind } from "@/lib/booking/types";
import { site } from "@/lib/content/site";
import { resolveLinkBase } from "@/lib/invites/base-url";
import {
  sendEmailQuietly,
  type EmailAttachment,
} from "@/lib/notifications/send";
import { configuredOrigin } from "@/lib/site/origin";

export async function bookingOrigin() {
  const base = await resolveLinkBase();
  return base.ok ? base.origin : configuredOrigin();
}

async function deliver(input: {
  context: MeetingEmailContext;
  kind: MeetingEmailKind;
  audience: MeetingActor;
  recipients: string[];
  email: BuiltEmail;
  fromName: string;
  replyTo?: string;
  attachments?: EmailAttachment[];
}) {
  const result = await sendEmailQuietly({
    to: input.recipients,
    subject: input.email.subject,
    body: input.email.body,
    html: input.email.html,
    fromName: input.fromName,
    replyTo: input.replyTo,
    attachments: input.attachments,
  });

  await logMeetingEmail({
    meetingId: input.context.meeting.id,
    kind: input.kind,
    audience: input.audience,
    recipients: input.recipients,
    status: result.sent
      ? "sent"
      : result.reason === "not-configured"
        ? "not_configured"
        : "failed",
    detail: result.sent ? null : (result.detail ?? null),
  });
  return result.sent;
}

function inviteFor(context: MeetingEmailContext, kind: MeetingEmailKind) {
  const { meeting, settings, origin } = context;
  const method = kind === "cancelled" ? "CANCEL" : "REQUEST";
  return {
    filename: "invite.ics",
    content: buildInvite(
      meeting,
      { ...settings, hostEmail: settings.notifyEmails[0] ?? site.email },
      method,
      manageUrl(origin, meeting.token),
    ),
    contentType: `text/calendar; charset=utf-8; method=${method}`,
  };
}

export async function sendGuestEmail(
  kind: MeetingEmailKind,
  context: MeetingEmailContext,
) {
  return deliver({
    context,
    kind,
    audience: "guest",
    recipients: [context.meeting.email],
    email: buildGuestEmail(kind, context),
    fromName: `${context.settings.hostName} from ${site.name}`,
    replyTo: context.settings.notifyEmails[0],
    attachments: kind === "reminder" ? [] : [inviteFor(context, kind)],
  });
}

export async function notifyBoth(
  kind: Exclude<MeetingEmailKind, "reminder">,
  context: MeetingEmailContext,
) {
  const hosts = context.settings.notifyEmails;
  const [guestSent] = await Promise.all([
    sendGuestEmail(kind, context),
    hosts.length
      ? deliver({
          context,
          kind,
          audience: "host",
          recipients: hosts,
          email: buildHostEmail(kind, context),
          fromName: site.name,
          replyTo: context.meeting.email,
          attachments: [inviteFor(context, kind)],
        })
      : false,
  ]);
  return guestSent;
}
