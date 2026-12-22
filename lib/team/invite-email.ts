import { ROLE_LABELS, type TeamRole } from "@/lib/team/records";
import type { InviteEmail } from "@/lib/invites/email";

export function buildInviteEmail({
  fullName,
  jobTitle,
  role,
  invitedBy,
  origin,
}: {
  fullName: string;
  jobTitle: string;
  role: TeamRole;
  invitedBy: string;
  origin: string | null;
}): InviteEmail {
  const firstName = fullName.split(/\s+/)[0] ?? fullName;
  const signIn = origin ? `${origin}/login` : "the sign in page";

  return {
    subject: `Your Gamma Developers account`,
    body: [
      `Hi ${firstName},`,
      "",
      `You have an account on the Gamma Developers portal as ${jobTitle} (${ROLE_LABELS[role]}).`,
      "",
      "1. Set your password with the link at the end of this email. It works for 24 hours.",
      `2. Sign in at ${signIn} with this email address and your new password.`,
      "3. Install the app on your phone and your laptop.",
      "",
      `Link expired? Open ${signIn}, press "Forgot password?" and you get a new one.`,
      "",
      "Android phone: open the portal in Chrome, tap the three dots at the top right, tap Install app (or Add to home screen), then Install.",
      "iPhone: open the portal in Safari, tap the Share button, tap Add to Home Screen, then Add.",
      "Laptop: open the portal in Chrome or Edge, click the install icon at the right end of the address bar, then Install.",
      "",
      "After installing, open the app and turn on notifications when it asks.",
      "",
      invitedBy,
    ].join("\n"),
  };
}
