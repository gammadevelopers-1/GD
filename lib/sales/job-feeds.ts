import {
  JOB_REGIONS,
  REGION_LABEL,
  SOURCE_LABEL,
  type JobKind,
  type JobRegion,
  type KeyedSource,
} from "@/lib/sales/jobs";

export type JobDraft = {
  sourceId: string;
  title: string;
  company: string;
  url: string;
  place: string;
  regions: JobRegion[];
  kind: JobKind;
  pay: string;
  postedAt: string;
  expiresAt: string;
};

const DAY = 86_400_000;
const KEEP_DAYS = 30;
// Their pages cannot be checked again, so these leave 14 days after the search last showed them.
const KEYED_SEEN = 14 * DAY;
// A company's own page is read again every few hours, so a job that is still there is still open.
const COMPANY_DAYS = 90;
const COMPANY_SEEN = 2 * DAY;

const NOT_OURS =
  /\b(trainer|dozent|tutor|annotat\w*|language project|pre-?sales|sales|business develop\w*|support engineer\w*|account (executive|manager)|recruit\w*|clinical|mechanical|electrical|structural|civil|construction|preconstruction|bim|field service|corporate development|revenue ops|future opening|talent (pool|community)|general application|unpaid|ai training|code (ranking|evaluation))\b/i;

// The first match wins, so the more exact names come first.
const KIND_RULES: [JobKind, RegExp][] = [
  ["full", /full[\s-]?stack/i],
  [
    "mobile",
    /\b(ios|android|flutter|react native|mobile (app|software|developer|engineer))\b/i,
  ],
  [
    "front",
    /front[\s-]?end|\b(react|angular|vue|ui (developer|engineer)|ux engineer|web developer|wordpress|webflow|shopify)\b/i,
  ],
  ["back", /back[\s-]?end/i],
  [
    "design",
    /\b(product|ux|ui|user experience|user interface|web|graphic|visual|brand|marketing|interaction|motion|content) (& |and )?([\w/&]+ )?design(er|ers)?\b|\bdesign lead\b/i,
  ],
  [
    "ai",
    /\b(ai|a\.i\.|ml|llms?|nlp|genai|agentic|mlops|machine learning|deep learning|computer vision)\b.*\b(engineer\w*|developer|scientist|research\w*|architect|technical staff)\b|\b(engineer|developer|architect|scientist)\b.*\b(ai|ml|llms?|genai|machine learning)\b|\bdata (scientist|engineer\w*|architect|platform engineer)\b|\b(analytics|databricks|snowflake|etl) (engineer\w*|developer)\b/i,
  ],
  [
    "qa",
    /\b(a?qa|sdet|quality assurance|test automation|automation test\w*|(software )?test(er|ers| engineer))\b/i,
  ],
  [
    "devops",
    /\b(dev(sec)?ops|sre|site reliability|kubernetes|(cloud|(?<!power )platform|infrastructure|network|security|systems?|aws|azure|gcp|iam|identity)\b.*\b(engineer\w*|architect|administrator|admin|developer)|(database|systems?|cloud) administrator|dba)\b/i,
  ],
  [
    "back",
    /\b(java|python|golang|node(\.?js)?|php|laravel|symfony|ruby|rails|django|scala|rust|c\+\+)\b|\.net\b|\bc#/i,
  ],
  [
    "software",
    /\b(software|developer|programmer|web engineer|application engineer|engineering manager|(head|director|vp) of engineering|engineering lead|(solutions?|technical|enterprise) architect|\w*entwickler(in)?|d[ée]veloppeur|desarrollador|sviluppatore|programista)\b/i,
  ],
];

export function jobKind(title: string): JobKind | null {
  if (NOT_OURS.test(title)) return null;
  return KIND_RULES.find(([, rule]) => rule.test(title))?.[0] ?? null;
}

const OFFICE = /\b(hybrid|on-?site|in-office|in office)\b/i;
const OFFICE_TEXT =
  /\b(this (role|position|job) is|this is an?) (an? )?(hybrid|on-?site|in-office)\b/i;

export const needsOffice = (title: string, text = "") =>
  (OFFICE.test(title) && !/\bremote\b/i.test(title)) || OFFICE_TEXT.test(text);

const EU =
  "Austria|Belgium|Bulgaria|Croatia|Cyprus|Czechia|Czech Republic|Denmark|Estonia|Finland|France|Germany|Greece|Hungary|Ireland|Italy|Latvia|Lithuania|Luxembourg|Malta|Netherlands|Poland|Portugal|Romania|Slovakia|Slovenia|Spain|Sweden";
const COUNTRY: [JobRegion, Set<string>][] = [
  ["us", new Set(["United States", "United States of America", "USA"])],
  [
    "uk",
    new Set([
      "United Kingdom",
      "United Kingdom of Great Britain and Northern Ireland",
      "UK",
    ]),
  ],
  ["eu", new Set([...EU.split("|"), "Europe", "European Union"])],
];

const US_NAMES = "United States|USA|US|North America|Americas|NAMER";
const US_STATES =
  "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming";
const US_CODES =
  "AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC";
const IN_TEXT: [JobRegion, RegExp][] = [
  [
    "us",
    new RegExp(
      `\\b(${US_NAMES}|${US_STATES})\\b|\\bU\\.S\\.|, (${US_CODES})\\b`,
    ),
  ],
  ["uk", /\b(United Kingdom|UK|Great Britain|England|Scotland|Wales|London)\b/],
  [
    "eu",
    new RegExp(`\\b(Europe|European Union|EU|EMEA|(?<!Northern )(${EU}))\\b`),
  ],
];
const ELSEWHERE =
  /\b(Canada|CAN|Mexico|Brazil|Argentina|Chile|Colombia|Peru|Uruguay|Costa Rica|LATAM|Latin America|India|Pakistan|Philippines|Japan|China|Singapore|Thailand|Vietnam|Indonesia|Malaysia|Korea|Taiwan|APAC|Asia|Australia|New Zealand|Turkey|Türkiye|Israel|UAE|Dubai|Egypt|Nigeria|Kenya|South Africa|Africa|Ukraine|Serbia|Switzerland|Norway)\b/;

const regionsOf = (countries: string[]) =>
  COUNTRY.filter(([, names]) => countries.some((name) => names.has(name))).map(
    ([region]) => region,
  );

const shortName = (name: string) => {
  if (/^Europe/.test(name)) return REGION_LABEL.eu;
  const [region] = regionsOf([name]);
  return region && region !== "eu" ? REGION_LABEL[region] : name;
};

const regionsIn = (text: string) =>
  IN_TEXT.filter(([, rule]) => rule.test(text)).map(([region]) => region);

const US_NAMED = new RegExp(`\\b(${US_NAMES})\\b|\\bU\\.S\\.`);
const namedIn = (text: string) =>
  regionsIn(text).filter((region) => region !== "us" || US_NAMED.test(text));

const REGION_NAMES = new Intl.DisplayNames(["en"], { type: "region" });
const countryName = (country: string) => {
  const code = country.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return country.trim();
  return REGION_NAMES.of(code === "UK" ? "GB" : code) ?? "";
};

type Place = { regions: JobRegion[]; place: string };

const placed = (regions: JobRegion[], names: string[] = []): Place | null =>
  regions.length
    ? {
        regions,
        place:
          names.length && names.length < 3
            ? names.map(shortName).join(", ")
            : JOB_REGIONS.filter((region) => regions.includes(region))
                .map((region) => REGION_LABEL[region])
                .join(", "),
      }
    : null;

const ENTITY: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

const decode = (text: string) =>
  text.replace(/&(#x?[\da-f]+|[a-z]+);/gi, (whole, name: string) => {
    if (!name.startsWith("#")) return ENTITY[name.toLowerCase()] ?? whole;
    const code = /^#x/i.test(name)
      ? parseInt(name.slice(2), 16)
      : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
const plain = (html: string) => tidy(decode(html.replace(/<[^>]*>/g, " ")));

const items = (xml: string) => xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];

function tag(item: string, name: string) {
  const inside = new RegExp(
    `<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`,
  ).exec(item)?.[1];
  if (!inside) return "";
  const raw = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(inside);
  return raw ? raw[1] : decode(inside);
}

const onSite = (link: string, host?: string) => {
  try {
    const url = new URL(link);
    return (
      url.protocol === "https:" &&
      (!host || url.hostname === host || url.hostname.endsWith(`.${host}`))
    );
  } catch {
    return false;
  }
};

function draft(
  job: {
    id: string;
    title: string;
    company: string;
    url: string;
    host?: string;
    pay?: string;
    text?: string;
    posted: number;
    expires?: number;
    days?: number;
  },
  where: Place | null,
): JobDraft | null {
  const title = tidy(job.title).slice(0, 300);
  const kind = jobKind(title);
  if (
    !where ||
    !kind ||
    !job.id ||
    job.id.length > 600 ||
    job.url.length > 1000 ||
    !Number.isFinite(job.posted) ||
    !onSite(job.url, job.host) ||
    needsOffice(title, job.text)
  )
    return null;
  const last = job.posted + (job.days ?? KEEP_DAYS) * DAY;
  const expires = job.expires ? Math.min(job.expires, last) : last;
  return {
    sourceId: job.id,
    title,
    company: tidy(job.company).slice(0, 200),
    url: job.url,
    place: where.place,
    regions: where.regions,
    kind,
    pay: job.pay ?? "",
    postedAt: new Date(job.posted).toISOString(),
    expiresAt: new Date(expires).toISOString(),
  };
}

const kept = (jobs: (JobDraft | null)[]) =>
  jobs.filter((job): job is JobDraft => job !== null);

export type HimalayasJob = {
  title: string;
  companyName: string;
  employmentType?: string;
  minSalary?: number | null;
  maxSalary?: number | null;
  salaryPeriod?: string | null;
  currency?: string | null;
  locationRestrictions?: string[] | null;
  description?: string | null;
  pubDate: number;
  expiryDate?: number | null;
  applicationLink: string;
  guid: string;
};

const PERIOD: Record<string, string> = {
  hourly: "an hour",
  weekly: "a week",
  fortnightly: "every 2 weeks",
  monthly: "a month",
  annual: "a year",
};

export function payLabel({
  minSalary,
  maxSalary,
  salaryPeriod,
  currency,
}: Pick<
  HimalayasJob,
  "minSalary" | "maxSalary" | "salaryPeriod" | "currency"
>) {
  const amounts = [minSalary, maxSalary].filter((value): value is number =>
    Boolean(value && value > 0),
  );
  if (!amounts.length || !/^[A-Z]{3}$/.test(currency ?? "")) return "";
  const money = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency ?? "USD",
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const text = [...new Set(amounts.map((value) => money.format(value)))];
  return `${text.join(" to ")} ${PERIOD[salaryPeriod ?? "annual"] ?? ""}`.trim();
}

export function readHimalayas(jobs: HimalayasJob[]) {
  return kept(
    jobs.map((job) => {
      const countries = job.locationRestrictions ?? [];
      return draft(
        {
          id: job.guid,
          title: job.title,
          company: job.companyName,
          url: job.applicationLink,
          host: "himalayas.app",
          pay: payLabel(job),
          text: plain(job.description ?? ""),
          posted: job.pubDate * 1000,
          expires: job.expiryDate ? job.expiryDate * 1000 : undefined,
        },
        countries.length
          ? placed(regionsOf(countries), countries)
          : placed(["world"]),
      );
    }),
  );
}

const FLAG = /\p{Regional_Indicator}{2}/u;

const countryNames = (text: string) =>
  text
    .split(FLAG)
    .map((name) =>
      tidy(name)
        .replace(/(,? and|,)$/, "")
        .replace(/ of Great Britain and Northern Ireland$| of America$/, ""),
    )
    .filter(Boolean);

// "Anywhere in the World" is often wrong there, so the country, the location line and the title are read first.
function wwrPlace(item: string, title: string, about: string) {
  const countries = countryNames(tag(item, "country"));
  if (countries.length) return placed(regionsOf(countries), countries);

  const named = regionsIn(title);
  if (!named.length && ELSEWHERE.test(title)) return null;

  const region = tag(item, "region");
  if (!/anywhere/i.test(region)) return placed(regionsIn(region));

  const line = /Headquarters:\s*(?:<\/strong>)?([^<\n]*)/i.exec(about)?.[1];
  const base = tidy(decode(line ?? ""));
  const exact = /[a-z]/i.test(base.replace(/remote/gi, ""));
  if (/remote/i.test(base) && exact) return placed(regionsIn(base));

  if (named.length) return placed(named);

  const home = regionsIn(base);
  return home.length
    ? { regions: [...home, "world" as const], place: REGION_LABEL.world }
    : placed(["world"]);
}

export function readWeWorkRemotely(xml: string) {
  return kept(
    items(xml).map((item) => {
      const name = tag(item, "title");
      const cut = name.indexOf(": ");
      const title = cut > 0 ? name.slice(cut + 2) : name;
      const about = tag(item, "description");
      return draft(
        {
          id: tag(item, "guid"),
          title,
          company: cut > 0 ? name.slice(0, cut) : "",
          url: tag(item, "link"),
          host: "weworkremotely.com",
          text: plain(about),
          posted: Date.parse(tag(item, "pubDate")),
          expires: Date.parse(tag(item, "expires_at")) || undefined,
        },
        wwrPlace(item, title, about),
      );
    }),
  );
}

export function readJobspresso(xml: string) {
  return kept(
    items(xml).map((item) => {
      const [company = "", where = ""] = tag(item, "dc:creator").split("<br>");
      const names = tidy(decode(where).replace("⚲", ""))
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean);
      return draft(
        {
          id: tag(item, "guid"),
          title: tag(item, "title"),
          company: decode(company),
          url: tag(item, "link"),
          host: "jobspresso.co",
          text: plain(tag(item, "content:encoded")),
          posted: Date.parse(tag(item, "pubDate")),
        },
        names.includes("Worldwide")
          ? placed(["world"])
          : placed(regionsOf(names), names),
      );
    }),
  );
}

const elsewhere = (text: string) =>
  ELSEWHERE.test(text) && !regionsIn(text).length;

const WORLD = /\b(global|worldwide|anywhere)\b/i;

// "You must be based in India", or a line that starts with "Based in India".
const LIVES_ELSEWHERE = new RegExp(
  `(\\b(must|need to|candidates?|applicants?|you|you['\u2019]re)\\b[^.\\n]{0,40}\\b|^[^\\w\\n]*)(based|located|resid(e|ing)|live|living) in (the )?${ELSEWHERE.source}`,
  "im",
);

export type GoogleJob = {
  job_title: string;
  employer_name: string;
  job_apply_link: string;
  apply_options?: { apply_link: string }[] | null;
  job_description?: string | null;
  job_is_remote?: boolean | null;
  job_posted_at_timestamp?: number | null;
  job_country?: string | null;
  job_salary_string?: string | null;
};

const KEYED_HOST: Record<KeyedSource, string> = {
  linkedin: "linkedin.com",
  indeed: "indeed.com",
  wellfound: "wellfound.com",
};

const WORDS = [
  "software engineer",
  "full stack developer",
  "AI engineer",
  "frontend developer",
  "backend developer",
  "devops engineer",
  "mobile developer",
  "QA engineer",
  "product designer",
];
const EU_TURNS = ["de", "ie", "nl", "fr", "es", "pl", "pt", "se"];

// 6 searches a day in total, so a month stays under the 200 of the free plan.
// Google has no Indeed jobs for the UK. The wording is what gave the most jobs for each site.
export function googleAsks(source: KeyedSource, day: number) {
  const countries = {
    linkedin: ["us", "gb", EU_TURNS[day % EU_TURNS.length]],
    indeed: ["us", "us"],
    wellfound: ["us"],
  }[source];
  const turn = day + (source === "indeed" ? 4 : 0);
  const site = SOURCE_LABEL[source].toLowerCase();
  return countries.map((country, at) => {
    const words = WORDS[(turn + at) % WORDS.length];
    return {
      country,
      query:
        source === "wellfound"
          ? `${words} via ${site}`
          : `remote ${words} jobs ${site}`,
    };
  });
}

const withoutTags = (link: string) => {
  const url = new URL(link);
  for (const key of [...url.searchParams.keys()])
    if (key.startsWith("utm_")) url.searchParams.delete(key);
  return url.href;
};

export function readGoogle(
  source: KeyedSource,
  jobs: GoogleJob[],
  asked: string,
  now = Date.now(),
) {
  const host = KEYED_HOST[source];
  return kept(
    jobs.map((job) => {
      const link = [
        job.job_apply_link,
        ...(job.apply_options ?? []).map((option) => option.apply_link),
      ].find((one) => onSite(one, host));
      if (
        !link ||
        job.job_is_remote === false ||
        elsewhere(job.job_title) ||
        LIVES_ELSEWHERE.test(job.job_description ?? "")
      )
        return null;
      const country = countryName(job.job_country || asked);
      const named = regionsIn(job.job_title);
      const pay = tidy(job.job_salary_string ?? "");
      return draft(
        {
          id: withoutTags(link),
          title: job.job_title,
          company: job.employer_name ?? "",
          url: link,
          host,
          pay: /\d.* an? (hour|day|week|month|year)$/.test(pay)
            ? pay.replace(/\s*[\u2013\u2014]\s*/g, " to ").slice(0, 80)
            : "",
          text: tidy(job.job_description ?? ""),
          posted: job.job_posted_at_timestamp
            ? job.job_posted_at_timestamp * 1000
            : now,
          expires: now + KEYED_SEEN,
        },
        named.length
          ? placed(named)
          : WORLD.test(job.job_title)
            ? placed(["world"])
            : placed(regionsOf([country]), [country]),
      );
    }),
  );
}

export type HiringSystem = "ashby" | "greenhouse" | "lever";

type Opening = {
  title: string;
  url: string;
  place: string;
  country: string;
  text: string;
  posted: number;
};

type AshbyPage = {
  jobs?: {
    title: string;
    location?: string | null;
    secondaryLocations?: { location?: string | null }[] | null;
    address?: { postalAddress?: { addressCountry?: string | null } } | null;
    workplaceType?: string | null;
    isListed?: boolean;
    publishedAt: string;
    jobUrl: string;
    descriptionPlain?: string | null;
  }[];
};
type GreenhousePage = {
  jobs?: {
    title: string;
    location?: { name?: string | null } | null;
    first_published?: string | null;
    updated_at: string;
    absolute_url: string;
  }[];
};
type LeverPage = {
  text: string;
  categories?: { location?: string; allLocations?: string[] };
  country?: string | null;
  workplaceType?: string;
  createdAt: number;
  hostedUrl: string;
  descriptionPlain?: string;
}[];

const OPENINGS: Record<HiringSystem, (page: unknown) => Opening[]> = {
  ashby: (page) =>
    ((page as AshbyPage).jobs ?? [])
      .filter((job) => job.workplaceType === "Remote" && job.isListed !== false)
      .map((job) => ({
        title: job.title,
        url: job.jobUrl,
        place: [
          job.location,
          ...(job.secondaryLocations ?? []).map((one) => one.location),
        ].join("; "),
        country: job.address?.postalAddress?.addressCountry ?? "",
        text: job.descriptionPlain ?? "",
        posted: Date.parse(job.publishedAt),
      })),
  greenhouse: (page) =>
    ((page as GreenhousePage).jobs ?? []).map((job) => ({
      title: job.title,
      url: job.absolute_url,
      place: (job.location?.name ?? "")
        .split(/[;|]/)
        .filter((part) => /remote/i.test(part))
        .join("; "),
      country: "",
      text: "",
      posted: Date.parse(job.first_published ?? job.updated_at),
    })),
  lever: (page) =>
    (page as LeverPage)
      .filter((job) => job.workplaceType === "remote")
      .map((job) => ({
        title: job.text,
        url: job.hostedUrl,
        place: [
          job.categories?.location,
          ...(job.categories?.allLocations ?? []),
        ].join("; "),
        country: job.country ?? "",
        text: job.descriptionPlain ?? "",
        posted: job.createdAt,
      })),
};

// Only "Remote" with no country is not enough to know the region, so it is left out.
function openingPlace({ title, place, country }: Opening) {
  if (elsewhere(title) || elsewhere(place)) return null;
  const home = countryName(country);
  const named = namedIn(place);
  if (!named.length && WORLD.test(place)) return placed(["world"]);
  const regions = named.length
    ? named
    : home
      ? regionsOf([home])
      : regionsIn(place);
  const exact =
    regionsOf([home]).join() === regions.join() &&
    (!named.length || place.includes(home));
  return placed(regions, exact ? [home] : []);
}

export function readHiringPage(
  system: HiringSystem,
  company: string,
  page: unknown,
  now = Date.now(),
) {
  return kept(
    OPENINGS[system](page).map((opening) => {
      const url = opening.url.replace(/^http:/, "https:");
      return draft(
        {
          id: url,
          title: opening.title,
          company,
          url,
          text: tidy(opening.text),
          posted: opening.posted,
          expires: now + COMPANY_SEEN,
          days: COMPANY_DAYS,
        },
        openingPlace(opening),
      );
    }),
  );
}
