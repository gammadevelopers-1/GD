export type PrivateNote = { id: string; body: string; updatedAt: string };

export const NOTE_MAX = 20000;

// The first line is the title, the rest is shown small under it.
export function noteLines(body: string) {
  const [title = "", ...rest] = body
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return { title, rest: rest.join(" ") };
}
