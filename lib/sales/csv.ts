import {
  cleanLink,
  cleanLinkedin,
  cleanLinkedinId,
  linkedinIdOf,
} from "@/lib/sales/linkedin";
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
  linkedinId: "LinkedIn ID",
  company: "Company",
  companyLinkedinUrl: "Company LinkedIn",
  companyWebsite: "Company website",
  jobTitle: "Job title",
  email: "Email",
  phone: "Phone",
  location: "Location",
  background: "Background",
} as const;
export type CsvField = keyof typeof CSV_FIELDS;

const GUESSES: [CsvField, RegExp][] = [
  [
    "linkedinId",
    /sales ?navigator ?id|linkedin ?(member ?)?id$|^(member|profile) ?id$/,
  ],
  ["companyLinkedinUrl", /company.*linkedin/],
  ["companyWebsite", /company.*(website|domain|site)|^(website|domain)$/],
  ["firstName", /^first ?name$|^given name$/],
  ["lastName", /^last ?name$|^surname$|^family name$/],
  ["skip", /company.*(url|link|website|id|size)|^website$|image|photo|avatar/],
  [
    "linkedinUrl",
    /^(?!.*(e ?mail|conversation|chat|message|picture|photo|image|date)).*(linkedin.*(url|link|profile)|profile ?(url|link)|person.*url)|^(url|link|profile|linkedin)$/,
  ],
  ["company", /company|organi[sz]ation|employer|^business$/],
  ["jobTitle", /title|position|^role$|occupation|designation/],
  ["email", /^(?!.*(sent|repl|date|status|open|click)).*e-?mail/],
  ["phone", /^(?!.*(date|status)).*(phone|mobile|whatsapp)/],
  ["location", /location|city|country|region|geo/],
  ["fullName", /^(full ?)?name$|^(lead|contact|prospect|person)( name)?$/],
  ["background", /headline|summary|about|bio|note|industry|description/],
];

const LOOKS: Partial<Record<CsvField, (value: string) => boolean>> = {
  email: (value) => value.includes("@"),
  linkedinUrl: (value) => /linkedin\.com\//i.test(value),
  companyLinkedinUrl: (value) => /linkedin\.com\//i.test(value),
  companyWebsite: (value) => value.includes("."),
};

export function guessFields(
  headers: string[],
  rows: string[][] = [],
): CsvField[] {
  const guesses = headers.map((header) => {
    const name = header
      .toLowerCase()
      .replace(/[_\-.]+/g, " ")
      .trim();
    return GUESSES.find(([, test]) => test.test(name))?.[0] ?? "skip";
  });
  const filled = (index: number) => {
    const fits = LOOKS[guesses[index]] ?? ((value: string) => value !== "");
    return rows.reduce(
      (count, row) => count + (fits(row[index]?.trim() ?? "") ? 1 : 0),
      0,
    );
  };
  const best = new Map<CsvField, number>();
  guesses.forEach((field, index) => {
    if (field === "skip" || field === "background") return;
    const at = best.get(field);
    if (at === undefined || filled(index) > filled(at)) best.set(field, index);
  });
  return guesses.map((field, index) =>
    field === "skip" || field === "background" || best.get(field) === index
      ? field
      : "skip",
  );
}

export type ImportRow = {
  line: number;
  fullName: string;
  linkedinUrl: string;
  linkedinId: string;
  company: string;
  jobTitle: string;
  roleKind: RoleKind | null;
  email: string;
  phone: string;
  location: string;
  background: string;
  companyLinkedinUrl: string;
  companyWebsite: string;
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
    const givenId = cleanLinkedinId(pick("linkedinId"));
    const linkedinUrl =
      cleanLinkedin(pick("linkedinUrl")) ??
      (givenId.startsWith("ACw")
        ? cleanLinkedin(`linkedin.com/in/${givenId}`)
        : null);
    const linkedinId = givenId || linkedinIdOf(linkedinUrl);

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
    if (seen.has(key) || (linkedinId && seen.has(linkedinId)))
      return { ok: false, line, name: fullName, problem: "Twice in this file" };
    seen.add(key);
    if (linkedinId) seen.add(linkedinId);

    const email = pick("email").toLowerCase();
    const jobTitle = pick("jobTitle");
    return {
      ok: true,
      line,
      row: {
        line,
        fullName,
        linkedinUrl,
        linkedinId,
        company: pick("company"),
        jobTitle,
        roleKind: roleKindOf(jobTitle),
        email: EMAIL.test(email) ? email : "",
        phone: pick("phone"),
        location: pick("location"),
        companyLinkedinUrl: cleanLink(pick("companyLinkedinUrl")) ?? "",
        companyWebsite: cleanLink(pick("companyWebsite")) ?? "",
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
