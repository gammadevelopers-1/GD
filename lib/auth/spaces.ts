const SPACES = /[\s\u200B-\u200D\u2060\uFEFF]/g;

export function withoutSpaces(value: unknown) {
  return String(value ?? "").replace(SPACES, "");
}

export function dropSpaces(input: HTMLInputElement) {
  const clean = withoutSpaces(input.value);
  if (clean === input.value) return;
  const caret = input.selectionStart;
  const before =
    caret === null
      ? clean.length
      : withoutSpaces(input.value.slice(0, caret)).length;
  input.value = clean;
  input.setSelectionRange(before, before);
}
