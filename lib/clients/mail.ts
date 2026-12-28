import "server-only";

import type { BuiltEmail } from "@/lib/booking/email";
import { site } from "@/lib/content/site";
import { sendEmailQuietly } from "@/lib/notifications/send";

export async function mailClient(to: string, email: BuiltEmail) {
  const send = () =>
    sendEmailQuietly({
      to,
      subject: email.subject,
      body: email.body,
      html: email.html,
      fromName: site.name,
    });
  const first = await send();
  return first.sent || (await send()).sent;
}
