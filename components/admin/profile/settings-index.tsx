import Link from "next/link";
import type { Setting } from "@/lib/settings/pages";
import { FOCUS_RING } from "@/lib/admin-ui";
import { cn } from "@/lib/utils";

export function SettingsIndex({ items }: { items: Setting[] }) {
  const groups = [...new Set(items.map((item) => item.group))];

  return (
    <div className="space-y-9">
      {groups.map((group) => (
        <section key={group}>
          <h2 className="text-base font-semibold tracking-[-0.01em]">
            {group}
          </h2>
          <div className="mt-3 grid gap-x-8 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            {items
              .filter((item) => item.group === group)
              .map((item) => (
                <Link
                  key={item.title}
                  href={item.href ?? `/settings?tab=${item.tab}`}
                  className={cn(
                    "-mx-3 block rounded-xl px-3 py-2.5 transition-colors duration-150 hover:bg-black/[0.04]",
                    FOCUS_RING,
                  )}
                >
                  <span className="text-gd-green-ink block text-[15px] font-medium">
                    {item.title}
                  </span>
                  <span className="text-muted-foreground mt-1 block max-w-80 text-[13px] leading-[1.45]">
                    {item.text}
                  </span>
                </Link>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}
