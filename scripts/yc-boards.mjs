// Finds the public hiring pages of remote-friendly YC companies and writes lib/sales/yc-boards.ts.
import { writeFileSync } from "node:fs";

const COMPANIES = "https://yc-oss.github.io/api/companies/hiring.json";
const SYSTEMS = {
  ashby: {
    api: (id) => `https://api.ashbyhq.com/posting-api/job-board/${id}`,
    link: "jobs\\.ashbyhq\\.com/",
  },
  greenhouse: {
    api: (id) =>
      `https://boards-api.greenhouse.io/v1/boards/${id}/jobs?content=true`,
    link: "greenhouse\\.io/(?:embed/job_board(?:/js)?\\?for=)?",
  },
  lever: {
    api: (id) => `https://api.lever.co/v0/postings/${id}?mode=json`,
    link: "jobs\\.lever\\.co/",
  },
};

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hostOf = (site) => {
  try {
    return new URL(site).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};

async function read(url, wait) {
  try {
    const answer = await fetch(url, {
      signal: AbortSignal.timeout(wait),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; JobReader/1.0)" },
    });
    return answer.ok ? await answer.text() : "";
  } catch {
    return "";
  }
}

// Another company can own the same short name, so the page must point back to this one.
async function belongs(company, host, system, id, text) {
  const words = text.replace(
    /https?:\/\/[^\s"<]*(ashbyhq|greenhouse|lever)\.[^\s"<]*/g,
    "",
  );
  if (new RegExp(`(?<![\\w-])${escape(host)}(?![\\w-])`, "i").test(words))
    return true;
  if (
    /\bY ?Combinator\b|\bYC\b/.test(words) &&
    new RegExp(`(?<!\\w)${escape(company.name)}(?!\\w)`).test(words)
  )
    return true;
  const link = new RegExp(
    `${SYSTEMS[system].link}${escape(id)}(?![\\w-])`,
    "i",
  );
  for (const path of ["", "/careers", "/jobs"])
    if (
      link.test(await read(company.website.replace(/\/$/, "") + path, 12_000))
    )
      return true;
  return false;
}

async function find(company) {
  const host = hostOf(company.website);
  if (!host) return null;
  for (const id of new Set([company.slug, host.split(".")[0]]))
    for (const system of Object.keys(SYSTEMS)) {
      const text = await read(
        SYSTEMS[system].api(encodeURIComponent(id)),
        25_000,
      );
      if (!text) continue;
      const body = JSON.parse(text);
      const jobs = Array.isArray(body) ? body : (body.jobs ?? []);
      if (jobs.length && (await belongs(company, host, system, id, text)))
        return [system, id, company.name];
    }
  return null;
}

const companies = JSON.parse(await read(COMPANIES, 60_000)).filter((company) =>
  company.regions?.some((region) => /remote/i.test(region)),
);
const boards = [];
const waiting = [...companies];
await Promise.all(
  Array.from({ length: 10 }, async () => {
    for (let next = waiting.pop(); next; next = waiting.pop()) {
      const board = await find(next);
      if (board) boards.push(board);
    }
  }),
);

const unique = [
  ...new Map(boards.map((board) => [board.slice(0, 2).join(), board])).values(),
].sort((a, b) => a[2].localeCompare(b[2], "en"));
if (unique.length < 100)
  throw new Error(`Only ${unique.length} pages found, the list is not changed`);
writeFileSync(
  new URL("../lib/sales/yc-boards.ts", import.meta.url),
  `import type { HiringSystem } from "@/lib/sales/job-feeds";

// Made by: npm run jobs:yc
export const YC_BOARDS: [HiringSystem, string, string][] = [
${unique.map((board) => `  [${board.map((part) => JSON.stringify(part)).join(", ")}],`).join("\n")}
];
`,
);
console.log(`${unique.length} of ${companies.length} companies`);
