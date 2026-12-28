import { BrandLogo } from "@/components/common/brand-logo";

// One centred column on the dark page, with a small Gamma line at the bottom.
export function AuthCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col items-center overflow-hidden px-5 pt-10 pb-6 sm:px-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_18%,rgba(47,232,92,0.13),transparent_29%),radial-gradient(circle_at_84%_72%,rgba(110,231,183,0.07),transparent_26%)]" />
      <section className="relative my-auto w-full max-w-[430px]">
        {children}
      </section>
      <p className="relative mt-10 flex items-center gap-2 text-xs text-white/45">
        Powered by
        <BrandLogo tone="light" alt="Gamma" className="h-2.5 opacity-60" />
      </p>
    </div>
  );
}

export function AuthTitle({
  title,
  note,
  children,
}: {
  title: React.ReactNode;
  note: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="text-center">
      {children}
      <h1 className="text-3xl font-semibold tracking-[-0.04em] text-balance text-white sm:text-[2.3rem] sm:leading-[1.15]">
        {title}
      </h1>
      <p className="mt-3 text-sm leading-6 text-white/55">{note}</p>
    </div>
  );
}
