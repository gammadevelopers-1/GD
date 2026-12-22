"use client";

import { useId, useState } from "react";
import { UsersRound } from "lucide-react";

import { Face } from "@/components/admin/work/face";
import type { ChatPerson } from "@/lib/chat/people";
import { cn } from "@/lib/utils";

type Option = { key: string; name: string; person: ChatPerson | null };

const GROUPS: Option[] = ["everyone", "team"].map((name) => ({
  key: name,
  name,
  person: null,
}));

const matches = (name: string, query: string) => {
  const low = name.toLowerCase();
  return low.startsWith(query) || low.includes(` ${query}`);
};

export function useMentions({
  inputRef,
  crowd,
  text,
  onText,
}: {
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  crowd: ChatPerson[];
  text: string;
  onText: (text: string) => void;
}) {
  const id = useId();
  const [at, setAt] = useState<{ start: number; query: string } | null>(null);
  const [index, setIndex] = useState(0);

  const options = at
    ? [
        ...crowd.map((person) => ({
          key: person.id,
          name: person.name,
          person,
        })),
        ...GROUPS,
      ].filter((option) => matches(option.name, at.query))
    : [];
  const active = Math.min(index, options.length - 1);

  function look(event: React.SyntheticEvent<HTMLTextAreaElement>) {
    const { value, selectionStart, selectionEnd } = event.currentTarget;
    const found =
      selectionStart === selectionEnd &&
      value
        .slice(0, selectionStart)
        .match(/(?:^|\s|\()@([^\s@]*(?: [^\s@]*)?)$/);
    const next = found
      ? {
          start: selectionStart - found[1].length - 1,
          query: found[1].toLowerCase(),
        }
      : null;
    if (next?.start === at?.start && next?.query === at?.query) return;
    setAt(next);
    setIndex(0);
  }

  function pick(option: Option) {
    const input = inputRef.current;
    if (!at || !input) return;
    const end = at.start + 1 + at.query.length;
    const put = `@${option.name} `;
    onText(text.slice(0, at.start) + put + text.slice(end).replace(/^ /, ""));
    setAt(null);
    const caret = at.start + put.length;
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(caret, caret);
    });
  }

  function key(event: React.KeyboardEvent) {
    if (!options.length || event.nativeEvent.isComposing) return false;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) setIndex((active + step + options.length) % options.length);
    else if (event.key === "Enter" || event.key === "Tab")
      pick(options[active]);
    else if (event.key === "Escape") setAt(null);
    else return false;
    event.preventDefault();
    return true;
  }

  return {
    id,
    options,
    active,
    look,
    pick,
    key,
    close: () => setAt(null),
    input: {
      "aria-autocomplete": "list" as const,
      "aria-controls": options.length ? id : undefined,
      "aria-activedescendant": options.length ? `${id}-${active}` : undefined,
    },
  };
}

export function MentionList({
  mentions,
}: {
  mentions: ReturnType<typeof useMentions>;
}) {
  const { id, options, active, pick } = mentions;
  if (!options.length) return null;
  return (
    <ul
      id={id}
      role="listbox"
      aria-label="Mention someone"
      className="bg-popover text-popover-foreground ring-foreground/10 absolute bottom-full left-0 z-20 mb-2 max-h-60 w-72 max-w-full overflow-y-auto rounded-lg p-1 shadow-md ring-1"
    >
      {options.map((option, index) => (
        <li
          key={option.key}
          id={`${id}-${index}`}
          ref={(item) => {
            if (index === active) item?.scrollIntoView({ block: "nearest" });
          }}
          role="option"
          aria-selected={index === active}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => pick(option)}
          className={cn(
            "hover:bg-accent flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md px-2 text-sm pointer-coarse:min-h-11",
            index === active && "bg-accent",
          )}
        >
          {option.person ? (
            <Face
              big
              name={option.name}
              photo={option.person.photo}
              online={option.person.online}
            />
          ) : (
            <span className="bg-secondary grid size-7 shrink-0 place-items-center rounded-full">
              <UsersRound className="size-3.5" />
            </span>
          )}
          <span className="truncate">
            {option.person ? option.name : `@${option.name}`}
          </span>
        </li>
      ))}
    </ul>
  );
}
