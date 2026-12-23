"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useOptimistic,
  useState,
  useTransition,
} from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Go = (href: string, replace?: boolean) => void;

const Target = createContext<string | null>(null);
const Going = createContext<Go>(() => {});

export const useGo = () => useContext(Going);

export function SalesNav({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [, start] = useTransition();
  const [target, aim] = useOptimistic<string | null>(null);
  const go = useCallback<Go>(
    (href, replace) =>
      start(() => {
        aim(href);
        if (replace) router.replace(href, { scroll: false });
        else router.push(href, { scroll: false });
      }),
    [router, aim],
  );
  return (
    <Going value={go}>
      <Target value={target}>{children}</Target>
    </Going>
  );
}

export function useGoal(path: string) {
  const target = useContext(Target);
  const go = useGo();
  const goal = useMemo(() => {
    if (!target) return null;
    const [at, text = ""] = target.split("?");
    return at === path ? new URLSearchParams(text) : null;
  }, [target, path]);
  return { goal, go };
}

function useLate(on: boolean, wait = 140) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = window.setTimeout(() => setLate(true), wait);
    return () => {
      window.clearTimeout(timer);
      setLate(false);
    };
  }, [on, wait]);
  return on && late;
}

export function WaitArea({
  path,
  fallback,
  className,
  children,
}: {
  path: string;
  fallback: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  const going = useGoal(path).goal !== null;
  const late = useLate(going);
  return (
    <div aria-busy={going} className={className}>
      <div
        hidden={late}
        className={cn(
          "transition-opacity duration-150",
          going && "pointer-events-none opacity-50",
        )}
      >
        {children}
      </div>
      {late ? fallback : null}
    </div>
  );
}

export function LinkGroup({
  label,
  items,
}: {
  label: string;
  items: { href: string; label: string; active: boolean }[];
}) {
  const target = useContext(Target);
  const go = useGo();
  const aimed = items.some((item) => item.href === target);
  return (
    <nav
      aria-label={label}
      className="bg-secondary flex h-9 items-center gap-0.5 rounded-lg p-[3px] md:h-8"
    >
      {items.map((item) => {
        const on = aimed ? item.href === target : item.active;
        return (
          <Button
            key={item.href}
            asChild
            variant="ghost"
            className={cn(
              "h-full rounded-md px-3",
              on
                ? "bg-white shadow-xs hover:bg-white"
                : "text-muted-foreground hover:text-foreground hover:bg-transparent",
            )}
          >
            <Link
              href={item.href}
              aria-current={on ? "page" : undefined}
              onNavigate={(event) => {
                event.preventDefault();
                if (!on) go(item.href);
              }}
            >
              {item.label}
            </Link>
          </Button>
        );
      })}
    </nav>
  );
}

const TYPING =
  'input, textarea, select, [contenteditable="true"], [role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"], [role="combobox"], [role="tablist"], [role="radiogroup"]';

export function useArrowKeys(turn: (way: -1 | 1) => void) {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      (event.target as HTMLElement).closest?.(TYPING) ||
      document.querySelector('[role="dialog"], [role="alertdialog"]')
    )
      return;
    if (event.key === "ArrowLeft") turn(-1);
    if (event.key === "ArrowRight") turn(1);
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);
}
