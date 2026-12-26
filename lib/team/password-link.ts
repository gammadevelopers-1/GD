import "server-only";

import { headers } from "next/headers";

import { hashIp } from "@/lib/audit/rate-limit";
import { withInviteLink } from "@/lib/invites/email";
import { linkBaseMessage, resolveLinkBase } from "@/lib/invites/base-url";
import { sendEmail } from "@/lib/notifications/send";
import { adminRpc, generatePasswordToken } from "@/lib/supabase/admin";

type Account = { id: string; email: string; name: string; client?: boolean };

export function passwordLink(
  origin: string,
  account: { id: string; email: string; token: string; client?: boolean },
) {
  const query = new URLSearchParams({
    token: account.token,
    email: account.email,
    id: account.id,
    ...(account.client ? { kind: "client" } : null),
  });
  return `${origin}/set-password?${query}`;
}

export async function emailPasswordLink(
  email: string,
): Promise<{ sent: true } | { sent: false; message: string }> {
  const headerList = await headers();
  const ip = headerList.get("x-forwarded-for")?.split(",")[0]?.trim();

  const base = await resolveLinkBase();
  if (!base.ok) return { sent: false, message: linkBaseMessage(base.reason) };

  const asked = await adminRpc("app_password_reset_ask", {
    address: email,
    ip: hashIp(ip || "unknown"),
  });
  if (!asked.ok) return { sent: false, message: asked.message };
  const account = asked.data as Account | null;
  if (!account)
    return {
      sent: false,
      message: "A link was just sent. Wait a minute, then try again.",
    };

  const token = await generatePasswordToken(account.email);
  if (!token.ok) return { sent: false, message: token.message };

  const result = await sendEmail({
    to: account.email,
    subject: "Set a new password for Gamma Developers",
    body: withInviteLink(
      [
        `Hi ${account.name.split(/\s+/)[0]},`,
        "",
        "Someone asked for a new password for your Gamma Developers account. The link below works once, for 24 hours.",
        "",
        "If this was not you, ignore this email. Your password stays the same.",
      ].join("\n"),
      passwordLink(base.origin, {
        id: account.id,
        email: account.email,
        token: token.token,
        client: account.client,
      }),
    ),
  });
  return result.sent
    ? { sent: true }
    : { sent: false, message: "The email could not be sent. Try again." };
}
