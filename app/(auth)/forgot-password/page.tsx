import Link from "next/link";
import type { Metadata } from "next";

import { AuthCard, AuthTitle } from "@/components/auth/auth-card";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = {
  title: "Forgot password",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <AuthCard>
      <AuthTitle
        title="Forgot your password?"
        note="We email you a link to set a new one."
      />

      <ForgotForm />

      <Link
        href="/login"
        className="mx-auto mt-8 block w-fit text-sm text-white/70 transition hover:text-white"
      >
        Back to sign in
      </Link>
    </AuthCard>
  );
}
