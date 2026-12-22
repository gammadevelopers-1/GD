import Link from "next/link";
import { AlertTriangle } from "lucide-react";

export function LinkSpentNotice({
  signInHref,
  isClient = false,
  className = "mt-6",
}: {
  signInHref: string;
  isClient?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`${className} rounded-2xl border border-amber-300/15 bg-amber-300/[0.07] p-5`}
    >
      <div className="flex gap-3">
        <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-200" />
        <div>
          <p className="text-sm leading-6 text-amber-100/75">
            This link has already been used or has expired. If you have set your
            password, sign in.{" "}
            {isClient
              ? "Otherwise ask your Gamma contact for a new one."
              : "Otherwise get a new link by email."}
          </p>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-amber-100">
            <Link href={signInHref} className="transition hover:text-white">
              Sign in now
            </Link>
            {isClient ? null : (
              <Link
                href="/forgot-password"
                className="transition hover:text-white"
              >
                Get a new link
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
