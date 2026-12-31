import { StickyNav } from "@/components/gamma/sticky-nav";

// The careers pages are one dark screen each, so they carry the site's nav
// but not its footer.
export default function CareersLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <StickyNav />
      {children}
    </>
  );
}
