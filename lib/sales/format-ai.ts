import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import { PLAN_SCHEMA, readPlan, type FormatPlan } from "@/lib/sales/format-rules";

const MODEL = "claude-sonnet-5-5";

const SYSTEM = `You plan the formatting of sales notes so they are easy to read at a glance. The notes arrive inside <notes> as numbered lines. You never write the notes' words: you reply with a plan, and the app applies it to the real text, so the words can never change.

Each line looks like "12 [tag] text". The tag says how the line looks now:
- p: a paragraph. p+ continues the paragraph of the line above, after a line break.
- h2, h3, h4: a heading.
- bullet, number, task: an item of a bulleted, numbered or checklist list. bullet2 is one level deeper. A + means it continues the item above.
- quote: a line inside a quote. quote+ continues the quote line above.
- file, code, divider: an attached file, a code block or a divider. These never change.

The plan has two parts:
- blocks: ranges of lines (from and to are line numbers) and the look they get. List only lines whose look should change. Every line you leave out keeps its current look. Ranges never overlap.
  - p: lines from..to become one paragraph, each on its own line. A range of one line makes that line a paragraph of its own.
  - h2, h3, h4: every line in the range becomes a heading.
  - bullet, number, task: every line in the range becomes one list item.
  - quote: lines from..to become one quote.
- marks: a piece of one line to make bold, italic or highlighted. Copy the text exactly from that line.

Good formatting here means:
- A short line that names a section becomes a heading: h2 for main sections, h3 inside them. Sections of the same rank get the same heading.
- A label at the start of a line, such as "Location:", "Company name :" or "Fleet size -", is bold.
- Lines that start with -, •, * or a number become list items. The app removes the marker.
- Each separate idea is its own paragraph. Lines that belong together stay in one paragraph.
- A few key facts, such as a meeting time, a budget or a decision, are highlighted. Use it rarely.
- A quoted message becomes a quote.
- Formatting that is already good stays as it is. A short plan is a good plan.

The user may add a request inside <request>. Follow it as far as the plan can.`;

export type FormatAnswer =
  { ok: true; plan: FormatPlan } | { ok: false; reason: string };

export function formatterReady() {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

const fail = (reason: string): FormatAnswer => ({ ok: false, reason });

export async function planFormat(
  lines: string[],
  ask: string,
): Promise<FormatAnswer> {
  const client = new Anthropic({ timeout: 90_000, maxRetries: 1 });
  const request = ask ? `<request>${ask}</request>\n\n` : "";
  const notes = lines.map((line, index) => `${index + 1} ${line}`).join("\n");

  try {
    const message = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "low",
        format: { type: "json_schema", schema: PLAN_SCHEMA },
      },
      system: SYSTEM,
      messages: [
        { role: "user", content: `${request}<notes>\n${notes}\n</notes>` },
      ],
    });

    if (message.stop_reason === "refusal")
      return fail("This text could not be formatted.");
    if (message.stop_reason === "max_tokens")
      return fail(
        "This is too long to format at once. Select a part and format that.",
      );

    const text = message.content
      .flatMap((block) => (block.type === "text" ? [block.text] : []))
      .join("");
    let plan: FormatPlan | null = null;
    try {
      plan = readPlan(JSON.parse(text));
    } catch {}
    return plan ? { ok: true, plan } : fail("Nothing came back. Try again.");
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
