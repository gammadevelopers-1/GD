import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getViewer } from "@/data/auth";
import { getClientViewer } from "@/data/portal";
import { AuthForm } from "@/components/portal/auth-form";
import { PortalCard } from "@/components/portal/portal-card";
import { signIn } from "./actions";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
};

const REASONS: Record<string, string> = {
  "password-set": "Your password is set. Sign in with it now.",
  access: "Sign in to see your project.",
  expired: "You were signed out after a while away. Sign in again.",
};

export default async function PortalSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const { reason } = await searchParams;
  if (await getClientViewer()) redirect("/portal");
  if (await getViewer()) redirect("/dashboard");

  return (
    <PortalCard
      eyebrow="Client access"
      title="Sign in to your project"
      intro={
        (reason ? REASONS[reason] : null) ??
        "Use your email and the password you chose."
      }
    >
      <AuthForm
        action={signIn}
        submit="Sign in"
        fields={[
          {
            name: "email",
            label: "Email",
            type: "email",
            autoComplete: "email",
            placeholder: "name@company.com",
          },
          {
            name: "password",
            label: "Password",
            type: "password",
            autoComplete: "current-password",
          },
        ]}
      />
      <Link
        href="/forgot-password"
        className="mt-5 block w-fit text-[13px] text-white/55 transition hover:text-white"
      >
        Forgot password?
      </Link>
    </PortalCard>
  );
}
