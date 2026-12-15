import { cleanLinkedin } from "@/lib/sales/linkedin";
import type { RoleKind } from "@/lib/sales/stages";

export type CsvTable = { headers: string[]; rows: string[][] };

export const MAX_ROWS = 10_000;

function delimiterOf(text: string) {
  const line = text.slice(0, text.search(/\r|\n/) + 1 || undefined);
  const count = (mark: string) => line.split(mark).length;
  return [",", ";", "\t"].reduce((best, mark) =>
    count(mark) > count(best) ? mark : best,
  );
}

export function parseCsv(input: string): CsvTable {
  const text = input.replace(/^﻿/, "");
  const mark = delimiterOf(text);
  const lines: string[][] = [];
  let line: string[] = [];
  let cell = "";
  let quoted = false;

  const endCell = () => {
    line.push(cell.trim());
    cell = "";
  };
  const endLine = () => {
    endCell();
    if (line.some(Boolean)) lines.push(line);
    line = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (char === '"' && !cell.trim()) {
      cell = "";
      quoted = true;
    } else if (char === mark) endCell();
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      endLine();
    } else cell += char;
  }
  if (cell || line.length) endLine();

  const [head = [], ...rows] = lines;
  return {
    headers: head.map((name, index) => name || `Column ${index + 1}`),
    rows: rows.map((row) => head.map((_, index) => row[index] ?? "")),
  };
}

export const CSV_FIELDS = {
  skip: "Do not import",
  fullName: "Full name",
  firstName: "First name",
  lastName: "Last name",
  linkedinUrl: "LinkedIn profile",
  company: "Company",
  jobTitle: "Job title",
  email: "Email",
  phone: "Phone",
  location: "Location",
  background: "Background",
} as const;
export type CsvField = keyof typeof CSV_FIELDS;

const GUESSES: [CsvField, RegExp][] = [
  ["firstName", /^first ?name$|^given name$/],
  ["lastName", /^last ?name$|^surname$|^family name$/],
  ["skip", /company.*(url|link|website|id|size)|^website$|image|photo|avatar/],
  [
    "linkedinUrl",
    /linkedin|profile ?(url|link)|person.*url|^(url|link|profile)$/,
  ],
  ["company", /company|organi[sz]ation|employer|^business$/],
  ["jobTitle", /title|position|^role$|occupation|designation/],
  ["email", /e-?mail/],
  ["phone", /phone|mobile|whatsapp/],
  ["location", /location|city|country|region|geo/],
  ["fullName", /^(full ?)?name$|^(lead|contact|prospect|person)( name)?$/],
  ["background", /headline|summary|about|bio|note|industry|description/],
];

export function guessFields(headers: string[]): CsvField[] {
  const used = new Set<CsvField>();
  return headers.map((header) => {
    const name = header
      .toLowerCase()
      .replace(/[_\-.]+/g, " ")
      .trim();
    const field = GUESSES.find(([, test]) => test.test(name))?.[0] ?? "skip";
    if (field === "skip" || field === "background") return field;
    if (used.has(field)) return "skip";
    used.add(field);
    return field;
  });
}

export type ImportRow = {
  fullName: string;
  linkedinUrl: string;
  company: string;
  jobTitle: string;
  roleKind: RoleKind | null;
  email: string;
  phone: string;
  location: string;
  background: string;
  update?: boolean;
};

export type ReadRow =
  | { ok: true; line: number; row: ImportRow }
  | { ok: false; line: number; name: string; problem: string };

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function roleKindOf(title: string): RoleKind | null {
  if (!title) return null;
  if (/founder/i.test(title)) return "founder";
  if (/\bowner\b|proprietor/i.test(title)) return "owner";
  return "other";
}

export function readRows(table: CsvTable, fields: CsvField[]): ReadRow[] {
  const seen = new Set<string>();
  return table.rows.map((cells, index) => {
    const line = index + 2;
    const pick = (field: CsvField) => cells[fields.indexOf(field)] ?? "";
    const fullName =
      pick("fullName") ||
      [pick("firstName"), pick("lastName")].filter(Boolean).join(" ");
    const linkedinUrl = cleanLinkedin(pick("linkedinUrl"));

    if (!linkedinUrl)
      return {
        ok: false,
        line,
        name: fullName,
        problem: pick("linkedinUrl")
          ? "Not a LinkedIn profile link"
          : "No LinkedIn profile",
      };
    if (!fullName) return { ok: false, line, name: "", problem: "No name" };
    const key = linkedinUrl.toLowerCase();
    if (seen.has(key))
      return { ok: false, line, name: fullName, problem: "Twice in this file" };
    seen.add(key);

    const email = pick("email").toLowerCase();
    const jobTitle = pick("jobTitle");
    return {
      ok: true,
      line,
      row: {
        fullName,
        linkedinUrl,
        company: pick("company"),
        jobTitle,
        roleKind: roleKindOf(jobTitle),
        email: EMAIL.test(email) ? email : "",
        phone: pick("phone"),
        location: pick("location"),
        background: cells
          .map((cell, i) =>
            fields[i] === "background" && cell
              ? `${table.headers[i]}: ${cell}`
              : "",
          )
          .filter(Boolean)
          .join("\n"),
      },
    };
  });
}

export function toCsv(headers: string[], rows: (string | number | null)[][]) {
  const cell = (value: string | number | null) => {
    const text = String(value ?? "");
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return `﻿${[headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`;
}
