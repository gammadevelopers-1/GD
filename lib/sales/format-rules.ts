// Whole notes, checked in the browser.
export const FORMAT_LIMIT = 300_000;
export const LINE_LIMIT = 4_000;
// One part, checked on the server.
export const PART_LIMIT = { lines: 200, chars: 20_000 };
export const ASK_LIMIT = 300;
// Formatting gives up on the AI after this and keeps the clean up only.
export const FORMAT_DEADLINE = 55_000;

export const BLOCK_TYPES = [
  "p",
  "h2",
  "h3",
  "h4",
  "bullet",
  "number",
  "task",
  "quote",
] as const;
export const MARK_TYPES = ["bold", "italic", "highlight"] as const;

export type BlockType = (typeof BLOCK_TYPES)[number];
export type MarkType = (typeof MARK_TYPES)[number];

export type FormatPlan = {
  blocks: { type: BlockType; from: number; to: number }[];
  marks: { line: number; text: string; mark: MarkType }[];
};

export const PLAN_SCHEMA = {
  type: "object",
  properties: {
    blocks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: [...BLOCK_TYPES] },
          from: { type: "integer" },
          to: { type: "integer" },
        },
        required: ["type", "from", "to"],
        additionalProperties: false,
      },
    },
    marks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          line: { type: "integer" },
          text: { type: "string" },
          mark: { type: "string", enum: [...MARK_TYPES] },
        },
        required: ["line", "text", "mark"],
        additionalProperties: false,
      },
    },
  },
  required: ["blocks", "marks"],
  additionalProperties: false,
};

const isInt = (value: unknown): value is number => Number.isInteger(value);
const oneOf = <T extends string>(
  list: readonly T[],
  value: unknown,
): value is T =>
  typeof value === "string" && (list as readonly string[]).includes(value);

// Keeps only the parts of a reply that have the right shape.
export function readPlan(value: unknown): FormatPlan | null {
  if (!value || typeof value !== "object") return null;
  const { blocks, marks } = value as Record<string, unknown>;
  if (!Array.isArray(blocks) || !Array.isArray(marks)) return null;
  return {
    blocks: blocks.flatMap((block) => {
      const { type, from, to } = (block ?? {}) as Record<string, unknown>;
      return oneOf(BLOCK_TYPES, type) && isInt(from) && isInt(to)
        ? [{ type, from, to }]
        : [];
    }),
    marks: marks.flatMap((item) => {
      const { line, text, mark } = (item ?? {}) as Record<string, unknown>;
      return isInt(line) &&
        typeof text === "string" &&
        text &&
        oneOf(MARK_TYPES, mark)
        ? [{ line, text, mark }]
        : [];
    }),
  };
}
