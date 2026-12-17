import "server-only";

import Anthropic from "@anthropic-ai/sdk";

const MODEL = "claude-opus-5-5";

const SYSTEM = `You tidy the formatting of sales notes. The notes arrive as HTML inside <notes>. Reply with the same notes as HTML, formatted so they are easy to read at a glance.

Never change the words. Keep every word, number, name, emoji and link, in the same order and with the same capital letters. Every line of the notes appears exactly once in your reply, even when two lines look alike. Do not fix spelling, translate, summarise, add titles or remove anything. Only the formatting may change.

Use only these tags: h2, h3, h4, p, br, strong, em, u, s, mark, code, a (keep its href), ul, ol, li, blockquote, hr, pre. For a checklist use <ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>text</p></li></ul>.

Good formatting here means:
- A short line that names a section becomes a heading: h2 for main sections, h3 inside them.
- A label before a colon, such as "Location:" or "Company name :", is bold.
- Lines that start with -, •, * or a number become real list items, and that marker is dropped.
- Each separate idea gets its own paragraph. Lines that belong together stay in one paragraph joined with <br>.
- A few key facts, such as a meeting time, a budget or a decision, are wrapped in <mark>. Use it rarely.
- A quoted message becomes a blockquote.
- Formatting that is already good stays as it is.

A paragraph that only says [[FILE 1]], [[FILE 2]] and so on stands for an attached file. Keep each one exactly as written, as its own <p>, in the same place.

The user may add a request inside <request>. Follow it only as far as it changes formatting, never by changing words.

Reply with the HTML only: no code fences and nothing before or after it.`;

export type FormatAnswer =
  { ok: true; html: string } | { ok: false; reason: string };

export function formatterReady() {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

const fail = (reason: string): FormatAnswer => ({ ok: false, reason });

export async function formatHtml(
  html: string,
  ask: string,
): Promise<FormatAnswer> {
  const client = new Anthropic({ timeout: 280_000 });
  const request = ask ? `<request>${ask}</request>\n\n` : "";

  try {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 64000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium" },
      system: SYSTEM,
      messages: [
        { role: "user", content: `${request}<notes>\n${html}\n</notes>` },
      ],
    });
    const message = await stream.finalMessage();

    if (message.stop_reason === "refusal")
      return fail("This text could not be formatted.");
    if (message.stop_reason === "max_tokens")
      return fail(
        "This is too long to format at once. Select a part and format that.",
      );

    const text = message.content
      .flatMap((block) => (block.type === "text" ? [block.text] : []))
      .join("")
      .replace(/^\s*```(?:html)?\s*/i, "")
      .replace(/\s*```\s*$/, "")
      .trim();
    return text
      ? { ok: true, html: text }
      : fail("Nothing came back. Try again.");
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError)
      return fail("The formatter key was rejected. Check ANTHROPIC_API_KEY.");
    if (error instanceof Anthropic.RateLimitError)
      return fail("Too many requests right now. Try again in a minute.");
    if (error instanceof Anthropic.APIConnectionTimeoutError)
      return fail("That took too long. Select a smaller part and format that.");
    if (error instanceof Anthropic.APIError)
      return fail("The formatter is not working right now. Try again.");
    throw error;
  }
}
