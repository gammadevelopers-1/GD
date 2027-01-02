// Green light from the top right over a faint grid. Its parent needs
// "relative isolate" and the dark ground.
export function CareersRays() {
  return (
    <>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background:
            "conic-gradient(from 164deg at 108% -16%, transparent 0deg, rgba(47,232,92,0.20) 7deg, transparent 16deg, transparent 24deg, rgba(47,232,92,0.28) 31deg, transparent 40deg, transparent 49deg, rgba(47,232,92,0.14) 56deg, transparent 65deg, transparent 74deg, rgba(47,232,92,0.18) 81deg, transparent 90deg)",
          filter: "blur(26px)",
          maskImage:
            "radial-gradient(125% 115% at 100% 0%, #000 0%, rgba(0,0,0,0.5) 44%, transparent 80%)",
          WebkitMaskImage:
            "radial-gradient(125% 115% at 100% 0%, #000 0%, rgba(0,0,0,0.5) 44%, transparent 80%)",
        }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.55]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(236,236,228,0.028) 1px, transparent 1px), linear-gradient(90deg, rgba(236,236,228,0.028) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
          maskImage:
            "radial-gradient(80% 74% at 50% 42%, #000 0%, transparent 78%)",
          WebkitMaskImage:
            "radial-gradient(80% 74% at 50% 42%, #000 0%, transparent 78%)",
        }}
      />
    </>
  );
}

// The careers pages: one dark screen each, drawn like the /contact and /work
// heroes. The whole page is the #hero, so the sticky nav stays dark over it.
export function CareersScreen({ children }: { children: React.ReactNode }) {
  return (
    <main id="top">
      <section
        id="hero"
        className="bg-dark relative isolate flex min-h-[100dvh] flex-col overflow-hidden"
      >
        <CareersRays />

        {/* Clears the fixed StickyNav. */}
        <div aria-hidden className="h-[72px] shrink-0" />

        <div className="mx-auto flex w-full max-w-[1180px] flex-1 items-center px-6 py-[clamp(12px,3vh,48px)]">
          {children}
        </div>
      </section>
    </main>
  );
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="t-eyebrow text-dim-dark flex items-center gap-3">
      <span aria-hidden className="bg-brand h-px w-8" />
      {children}
    </p>
  );
}

// The card on the right of a careers screen.
export function CareersCard({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`border-dark-line bg-dark-row/85 rounded-[20px] border shadow-[0_40px_90px_-50px_rgba(0,0,0,0.9)] backdrop-blur-sm ${className}`}
    >
      {children}
    </div>
  );
}

// A role's description as typed in the dashboard, in the same shape as a
// LinkedIn or WhatsApp post: a line between stars is a heading, a line that
// starts with "-", "•" or an emoji is a list item (shown with a green dot, so
// the page stays calm), "➖➖➖" lines are dropped, and *words* are bold.
const EMOJI =
  /^(?:\d\uFE0F?\u20E3|[\p{Extended_Pictographic}\p{Regional_Indicator}])[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D]*\s*/u;
const BULLET = /^[-•*]\s+/;
const HEADING = /^\*([^*]+)\*$/;
const DIVIDER = /^[➖—–\-_=~.\s]{3,}$/;

type Part =
  | { kind: "heading"; text: string }
  | { kind: "list"; items: string[] }
  | { kind: "text"; lines: string[] };

function partsOf(text: string): Part[] {
  const parts: Part[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const last = parts[parts.length - 1];
    if (!line || DIVIDER.test(line)) {
      if (last?.kind === "text" && !line)
        parts.push({ kind: "text", lines: [] });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      parts.push({
        kind: "heading",
        text: heading[1].replace(EMOJI, "").trim(),
      });
    } else if (BULLET.test(line) || EMOJI.test(line)) {
      const item = line.replace(BULLET, "").replace(EMOJI, "").trim();
      if (!item) continue;
      if (last?.kind === "list") last.items.push(item);
      else parts.push({ kind: "list", items: [item] });
    } else if (last?.kind === "text") {
      last.lines.push(line);
    } else {
      parts.push({ kind: "text", lines: [line] });
    }
  }
  return parts.filter((part) => part.kind !== "text" || part.lines.length);
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*[^*]+\*)/g).map((piece, index) =>
        /^\*[^*]+\*$/.test(piece) ? (
          <strong key={index} className="text-dark-head font-semibold">
            {piece.slice(1, -1)}
          </strong>
        ) : (
          piece
        ),
      )}
    </>
  );
}

export function RoleText({ text }: { text: string }) {
  return (
    <div className="space-y-4">
      {partsOf(text).map((part, index) => {
        if (part.kind === "heading")
          return (
            <h3 key={index} className="t-eyebrow text-brand pt-2 first:pt-0">
              {part.text}
            </h3>
          );
        if (part.kind === "list")
          return (
            <ul key={index} className="space-y-2">
              {part.items.map((item, at) => (
                <li
                  key={at}
                  className="text-dark-body relative pl-5 text-[15px] leading-[1.55]"
                >
                  <span
                    aria-hidden
                    className="bg-brand absolute top-[0.62em] left-0 size-1.5 rounded-full"
                  />
                  <Inline text={item} />
                </li>
              ))}
            </ul>
          );
        return (
          <p key={index} className="text-dark-body text-[15px] leading-[1.65]">
            {part.lines.map((line, at) => (
              <span key={at} className="block">
                <Inline text={line} />
              </span>
            ))}
          </p>
        );
      })}
    </div>
  );
}
