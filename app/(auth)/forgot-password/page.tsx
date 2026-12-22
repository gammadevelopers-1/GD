import Link from "next/link";
import type { Metadata } from "next";

import { BrandLogo } from "@/components/common/brand-logo";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = {
  title: "Forgot password · Internal platform",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden px-5 py-10 sm:px-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_18%,rgba(47,232,92,0.13),transparent_29%),radial-gradient(circle_at_84%_72%,rgba(110,231,183,0.07),transparent_26%)]" />

      <section className="relative w-full max-w-[430px]">
        <div className="mb-10 flex items-center gap-3">
          <BrandLogo tone="light" className="h-[24px]" />
        </div>
        <h1 className="text-3xl font-semibold tracking-[-0.04em] text-white sm:text-[2.3rem]">
          Forgot your password?
        </h1>
        <p className="mt-3 text-sm leading-6 text-white/55">
          We email you a link to set a new one.
        </p>

        <ForgotForm />

        <Link
          href="/login"
          className="mt-8 inline-block text-sm text-white/70 transition hover:text-white"
        >
          Back to sign in
        </Link>
      </section>
    </div>
  );
}
