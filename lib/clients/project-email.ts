import type { InviteEmail } from "@/lib/invites/email";

type Letter = { fullName: string; projectName: string; invitedBy: string };

const hello = (fullName: string) => `Hi ${fullName.split(/\s+/)[0]},`;

export function projectInviteEmail(
  { fullName, projectName, invitedBy }: Letter,
  link: string,
  signIn: string,
): InviteEmail {
  return {
    subject: `Follow ${projectName} with Gamma Developers`,
    body: [
      hello(fullName),
      "",
      `${projectName} has its own page now. You see what we are working on, your next meeting, your contract and shared files, and you can chat with the team there.`,
      "",
      "Choose a password to open it:",
      link,
      "",
      "The link works once, for 24 hours, and is only for you. After that, sign in here with your email and that password:",
      signIn,
      "",
      invitedBy,
    ].join("\n"),
  };
}

// For someone who already has a password from another project.
export function projectAddedEmail(
  { fullName, projectName, invitedBy }: Letter,
  link: string,
): InviteEmail {
  return {
    subject: `${projectName} is now on your Gamma Developers page`,
    body: [
      hello(fullName),
      "",
      `You can now follow ${projectName} too. Open it with the email and password you already have:`,
      link,
      "",
      invitedBy,
    ].join("\n"),
  };
}
