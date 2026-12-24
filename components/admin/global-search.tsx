"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  FolderKanban,
  ListChecks,
  Search,
  UserRound,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";

import {
  searchPortal,
  type SearchHit,
  type SearchResults,
} from "@/app/(admin)/search/actions";
import { Marked } from "@/components/admin/marked";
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
import {
  useCurrentScope,
  type SearchScope,
} from "@/lib/hooks/use-search-scope";
import { cn } from "@/lib/utils";

export type SearchPage = { label: string; href: string; icon: LucideIcon };

const GROUPS: { key: keyof SearchResults; label: string; icon: LucideIcon }[] =
  [
    { key: "projects", label: "Projects", icon: FolderKanban },
    { key: "tasks", label: "Tasks", icon: ListChecks },
    { key: "leads", label: "Leads", icon: UserRound },
    { key: "team", label: "Team", icon: UsersRound },
  ];

const BOX =
  "text-gd-green-ink border-gd-green/25 bg-gd-green/8 dark:border-gd-green/25 dark:bg-gd-green/8 h-10 w-full max-w-md min-w-0 shrink gap-2 rounded-full text-[13px] font-normal md:h-9";
const SEARCH_DELAY = 250;

const noChange = () => () => {};
const isMac = () => /Mac|iPhone|iPad/.test(navigator.userAgent);

export function GlobalSearch({ pages }: { pages: SearchPage[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const pageScope = useCurrentScope();
  const [everywhere, setEverywhere] = useState<string | null>(null);
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setEverywhere(null);
  }
  const scope = everywhere === pathname ? null : pageScope;
  const input = useRef<HTMLInputElement>(null);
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
      const box = input.current;
      if (box && document.activeElement !== box) {
        box.focus();
        box.select();
      } else setOpen((now) => !now);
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

  function openWith(text: string) {
    setOpen(true);
    type(text);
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
      {scope ? (
        <PageBox
          key={pathname}
          scope={scope}
          inputRef={input}
          shortcut={mac ? "⌘K" : "Ctrl K"}
          onEverywhere={openWith}
          onLeave={(text) => {
            scope.search("");
            setEverywhere(pathname);
            openWith(text);
          }}
        />
      ) : (
        <Button
          type="button"
          variant="outline"
          size="none"
          aria-keyshortcuts="Meta+K Control+K"
          onClick={() => setOpen(true)}
          className={cn(
            BOX,
            "hover:text-gd-green-ink hover:bg-gd-green/14 dark:hover:bg-gd-green/14 justify-start px-3.5",
          )}
        >
          <Search className="size-4" />
          Search
          <Kbd className="ml-auto max-md:hidden">{mac ? "⌘K" : "Ctrl K"}</Kbd>
        </Button>
      )}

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

// Searches the page that is open. Taking the chip away searches everywhere.
function PageBox({
  scope,
  inputRef,
  shortcut,
  onEverywhere,
  onLeave,
}: {
  scope: SearchScope;
  inputRef: React.RefObject<HTMLInputElement | null>;
  shortcut: string;
  onEverywhere: (text: string) => void;
  onLeave: (text: string) => void;
}) {
  const [text, setText] = useState(scope.value);
  const [seen, setSeen] = useState(scope.value);
  const [sent, setSent] = useState([scope.value]);
  const [inside, setInside] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  // The page can clear the search too. An answer to something typed earlier is
  // not a change from the page, so it never replaces newer words.
  if (seen !== scope.value) {
    setSeen(scope.value);
    if (scope.value === sent.at(-1)) setSent([scope.value]);
    else if (!sent.includes(scope.value)) {
      setSent([scope.value]);
      setText(scope.value);
    }
  }

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function send(next: string) {
    window.clearTimeout(timer.current);
    if (next === sent.at(-1)) return;
    setSent((list) => [...list, next]);
    scope.search(next);
  }

  function type(next: string) {
    setText(next);
    setInside(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => send(next.trim()), SEARCH_DELAY);
  }

  const word = text.trim();

  // Up is older, like in the chat.
  function step(by: number) {
    const next = (scope.at ?? 0) + by;
    if (scope.hits?.[next]) scope.goTo?.(next);
    setInside(false);
  }

  return (
    <div
      role="search"
      className={cn(
        BOX,
        "focus-within:border-gd-green/50 relative flex items-center border pr-3 pl-3.5",
        scope.modes && "max-w-xl",
      )}
      onFocus={() => setInside(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setInside(false);
      }}
    >
      {scope.busy ? (
        <Spinner className="size-4 shrink-0" />
      ) : (
        <Search className="size-4 shrink-0" />
      )}
      {scope.modes ? (
        <span
          role="group"
          aria-label="Search in"
          className="flex shrink-0 items-center gap-0.5"
        >
          {scope.modes.map((mode) => (
            <button
              key={mode.value}
              type="button"
              aria-pressed={mode.value === scope.mode}
              onClick={() => {
                scope.setMode?.(mode.value);
                inputRef.current?.focus();
              }}
              className={cn(
                "focus-visible:ring-gd-green/40 h-6 rounded-full px-2.5 text-xs font-medium outline-none focus-visible:ring-2",
                mode.value === scope.mode
                  ? "bg-gd-green/22"
                  : "hover:bg-gd-green/14 max-sm:hidden",
              )}
            >
              {mode.label}
            </button>
          ))}
        </span>
      ) : (
        <button
          type="button"
          aria-label={`Searching in ${scope.label}. Search everywhere instead`}
          onClick={() => onLeave(word)}
          className="bg-gd-green/14 hover:bg-gd-green/22 focus-visible:ring-gd-green/40 flex h-6 min-w-0 shrink-0 items-center gap-1 rounded-full pr-1.5 pl-2.5 text-xs font-medium outline-none focus-visible:ring-2"
        >
          <span className="max-w-20 truncate sm:max-w-40">
            <span className="max-sm:hidden">in </span>
            {scope.label}
          </span>
          <X className="size-3 shrink-0" />
        </button>
      )}
      <input
        ref={inputRef}
        type="search"
        value={text}
        maxLength={80}
        placeholder={scope.placeholder}
        aria-label={`Search in ${scope.label}`}
        aria-keyshortcuts="Meta+K Control+K"
        onChange={(event) => type(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            if (word !== scope.value) send(word);
            else if (scope.hits) step(event.shiftKey ? -1 : 1);
          }
          if (scope.hits && /^Arrow(Up|Down)$/.test(event.key)) {
            event.preventDefault();
            step(event.key === "ArrowUp" ? 1 : -1);
          }
          if (event.key === "Escape") {
            if (text) type("");
            else event.currentTarget.blur();
          }
          if (event.key === "Backspace" && !text && !event.repeat) onLeave("");
        }}
        className="text-foreground placeholder:text-gd-green-ink/75 h-full min-w-0 flex-1 bg-transparent text-base text-ellipsis outline-none md:text-[13px] [&::-webkit-search-cancel-button]:hidden"
      />
      {text ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            type("");
            inputRef.current?.focus();
          }}
          className="hover:bg-gd-green/14 grid size-6 shrink-0 place-items-center rounded-full"
        >
          <X className="size-3.5" />
        </button>
      ) : (
        <Kbd className="max-md:hidden">{shortcut}</Kbd>
      )}
      {inside && word ? (
        <div className="bg-popover text-popover-foreground absolute top-full right-0 left-0 z-40 mt-1.5 rounded-xl border border-black/10 p-1 shadow-lg max-sm:-right-20">
          {scope.hits?.length ? (
            <ul
              aria-label="Matching messages"
              className="mb-1 max-h-[min(20rem,50dvh)] overflow-y-auto overscroll-contain border-b border-black/10 pb-1"
            >
              {scope.hits.map((hit, index) => (
                <li key={hit.id}>
                  <button
                    type="button"
                    aria-current={index === scope.at || undefined}
                    onClick={() => {
                      scope.goTo?.(index);
                      setInside(false);
                    }}
                    className="hover:bg-accent focus-visible:bg-accent aria-[current]:bg-accent block w-full rounded-lg px-2.5 py-2 text-left outline-none"
                  >
                    <span className="flex items-baseline gap-2 text-xs">
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {hit.title}
                      </span>
                      <span className="text-muted-foreground shrink-0 tabular-nums">
                        {hit.note}
                      </span>
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-[13px] break-words">
                      <Marked text={hit.text} words={scope.value} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : scope.hits && word === scope.value ? (
            <p className="text-muted-foreground px-2.5 py-3 text-[13px]">
              {scope.busy ? "Searching older messages" : "No messages found"}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => onEverywhere(word)}
            className="hover:bg-accent focus-visible:bg-accent flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] outline-none md:min-h-9"
          >
            <Search className="text-muted-foreground size-4 shrink-0" />
            <span className="min-w-0 truncate">
              Search everywhere for &ldquo;{word}&rdquo;
            </span>
          </button>
        </div>
      ) : null}
    </div>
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
