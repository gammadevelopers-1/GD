// Splits a reply into what the person wrote and the earlier emails their mail
// app quoted under it.

const OUTLOOK = /^(-{2,}\s*original message\s*-{2,}|_{10,})$/i;

// The line above the quote. Gmail breaks a long one in two or three:
// "On Sat, 2 Jan 2027 at 19:32, Ghulam <careers@...>" and then "wrote:".
function attribution(lines: string[], at: number) {
  for (let size = 1; size <= 3; size += 1) {
    const last = lines[at + size - 1] ?? "";
    if (!last.trim() || last.startsWith(">")) return 0;
    const joined = lines
      .slice(at, at + size)
      .join(" ")
      .trim();
    if (/^On\s.{6,300}\swrote:$/.test(joined)) return size;
    // The same in any other language, when quoted lines follow.
    if (
      /\S+@\S+.*:$/.test(joined) &&
      lines
        .slice(at + size)
        .find((line) => line.trim())
        ?.startsWith(">")
    )
      return size;
  }
  return 0;
}

const isOutlook = (lines: string[], at: number) =>
  OUTLOOK.test(lines[at].trim()) ||
  (/^\*?From:\*?\s/i.test(lines[at]) &&
    /^\*?(Sent|Date):\*?\s/i.test(lines[at + 1] ?? ""));

export function splitQuote(body: string) {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  const whole = { fresh: body.trim(), quoted: "" };
  for (let at = 0; at < lines.length; at += 1) {
    if (isOutlook(lines, at)) return cut(lines, at, lines.length);
    const size = lines[at].trim() ? attribution(lines, at) : 0;
    if (!size && !lines[at].startsWith(">")) continue;
    // Anything written under the quote is part of the reply.
    let end = at + size;
    while (
      end < lines.length &&
      (!lines[end].trim() || lines[end].startsWith(">"))
    )
      end += 1;
    const marked = lines.slice(at + size, end).some((l) => l.startsWith(">"));
    return cut(lines, at, marked ? end : lines.length);
  }
  return whole;
}

function cut(lines: string[], from: number, to: number) {
  const text = (part: string[]) => part.join("\n").trim();
  return {
    fresh: [text(lines.slice(0, from)), text(lines.slice(to))]
      .filter(Boolean)
      .join("\n\n"),
    quoted: text(lines.slice(from, to)),
  };
}
