"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  FolderKanban,
  ListChecks,
  Search,
  UserRound,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

import {
  searchPortal,
  type SearchHit,
  type SearchResults,
} from "@/app/(admin)/search/actions";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { Spinner } from "@/components/ui/spinner";

export type SearchPage = { label: string; href: string; icon: LucideIcon };

const GROUPS: { key: keyof SearchResults; label: string; icon: LucideIcon }[] =
  [
    { key: "projects", label: "Projects", icon: FolderKanban },
    { key: "tasks", label: "Tasks", icon: ListChecks },
    { key: "leads", label: "Leads", icon: UserRound },
    { key: "team", label: "Team", icon: UsersRound },
  ];

const noChange = () => () => {};
const isMac = () => /Mac|iPhone|iPad/.test(navigator.userAgent);

export function GlobalSearch({ pages }: { pages: SearchPage[] }) {
  const router = useRouter();
  const mac = useSyncExternalStore(noChange, isMac, () => false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef("");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key?.toLowerCase() !== "k") return;
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey)
        return;
      event.preventDefault();
      setOpen((now) => !now);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  function type(next: string) {
    setQuery(next);
    window.clearTimeout(timer.current);
    const text = next.trim();
    latest.current = text;
    if (!text) {
      setResults(null);
      setState("idle");
      return;
    }
    setState("busy");
    timer.current = window.setTimeout(async () => {
      try {
        const found = await searchPortal(text);
        if (latest.current !== text) return;
        setResults(found);
        setState("idle");
      } catch {
        if (latest.current === text) setState("failed");
      }
    }, 200);
  }

  function change(next: boolean) {
    setOpen(next);
    if (!next) type("");
  }

  function go(href: string) {
    change(false);
    router.push(href);
  }

  const word = query.trim().toLowerCase();
  const shownPages = pages.filter((page) =>
    page.label.toLowerCase().includes(word),
  );
  const empty =
    !shownPages.length && !GROUPS.some(({ key }) => results?.[key].length);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="none"
        aria-keyshortcuts="Meta+K Control+K"
        onClick={() => setOpen(true)}
        className="text-gd-green-ink hover:text-gd-green-ink border-gd-green/25 bg-gd-green/8 hover:bg-gd-green/14 dark:border-gd-green/25 dark:bg-gd-green/8 dark:hover:bg-gd-green/14 h-10 w-full max-w-md min-w-0 shrink justify-start gap-2 rounded-full px-3.5 text-[13px] font-normal md:h-9"
      >
        <Search className="size-4" />
        Search
        <Kbd className="ml-auto max-md:hidden">{mac ? "⌘K" : "Ctrl K"}</Kbd>
      </Button>

      <Dialog open={open} onOpenChange={change}>
        <DialogContent
          showCloseButton={false}
          className="top-[12dvh] translate-y-0 overflow-hidden rounded-2xl p-0 sm:max-w-xl"
        >
          <DialogTitle className="sr-only">Search</DialogTitle>
          <DialogDescription className="sr-only">
            Projects, tasks, people and pages
          </DialogDescription>
          <Command shouldFilter={false} className="p-1.5">
            <CommandInput
              autoFocus
              value={query}
              onValueChange={type}
              maxLength={80}
              placeholder="Search projects, tasks, people"
              className="text-base md:text-sm"
            />
            <CommandList className="max-h-[min(26rem,60dvh)]">
              {GROUPS.map(({ key, label, icon }) => (
                <Hits
                  key={key}
                  label={label}
                  icon={icon}
                  hits={results?.[key] ?? []}
                  onPick={go}
                />
              ))}
              {shownPages.length ? (
                <CommandGroup heading="Pages">
                  {shownPages.map(({ label, href, icon: Icon }) => (
                    <CommandItem
                      key={href}
                      value={href}
                      onSelect={() => go(href)}
                      className="min-h-10"
                    >
                      <Icon />
                      {label}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}
              {state === "busy" && empty ? (
                <div className="grid place-items-center py-8">
                  <Spinner />
                </div>
              ) : state === "failed" ? (
                <p className="text-muted-foreground py-6 text-center text-sm">
                  Search did not work. Try again.
                </p>
              ) : empty ? (
                <p className="text-muted-foreground py-8 text-center text-sm">
                  Nothing found
                </p>
              ) : null}
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Hits({
  label,
  icon: Icon,
  hits,
  onPick,
}: {
  label: string;
  icon: LucideIcon;
  hits: SearchHit[];
  onPick: (href: string) => void;
}) {
  if (!hits.length) return null;
  return (
    <CommandGroup heading={label}>
      {hits.map((hit) => (
        <CommandItem
          key={hit.id}
          value={hit.href}
          onSelect={() => onPick(hit.href)}
          className="min-h-10"
        >
          <Icon />
          <span className="min-w-0 flex-1 truncate">{hit.title}</span>
          {hit.note ? (
            <span className="text-muted-foreground max-w-[45%] shrink-0 truncate text-xs">
              {hit.note}
            </span>
          ) : null}
        </CommandItem>
      ))}
    </CommandGroup>
  );
}
