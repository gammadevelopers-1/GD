import {
  BellRing,
  BriefcaseBusiness,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  ChartNoAxesColumn,
  CircleGauge,
  Files,
  Flame,
  FolderKanban,
  Handshake,
  IdCard,
  Images,
  KanbanSquare,
  LockKeyhole,
  Megaphone,
  MessagesSquare,
  ScrollText,
  Siren,
  UserPlus,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import type { TeamRole } from "@/lib/team/records";

export type TabLevel = "read" | "write";
export type TabAccess = Record<string, TabLevel>;

export type Tab = {
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
  group?: "Company" | "Employees" | "Sales";
  exact?: boolean;
  also?: string;
  // open: everyone has it. owner: the Super Admin, and an Admin who is given it.
  fixed?: "open" | "owner";
  // Everyone opens it for themselves. An Admin can be given it for the whole team, under this name.
  team?: string;
  // Shown in the top bar instead of the sidebar.
  topBar?: boolean;
  // Shown in the account menu at the bottom instead of the sidebar.
  inAccount?: boolean;
};

// The sidebar, the page checks and the access boxes for a person all read this
// list, so a new tab only has to be added here. Sales tabs start with sales_.
export const TABS: Tab[] = [
  {
    key: "dashboard",
    label: "Dashboard",
    href: "/dashboard",
    icon: CircleGauge,
    fixed: "open",
  },
  {
    key: "projects",
    label: "Projects",
    href: "/tasks/projects",
    icon: FolderKanban,
    also: "/tasks",
  },
  {
    key: "team",
    label: "Team",
    href: "/team",
    icon: UsersRound,
    fixed: "owner",
    inAccount: true,
  },
  {
    key: "announcements",
    label: "Announcements",
    href: "/announcements",
    icon: BellRing,
    group: "Company",
    fixed: "open",
  },
  {
    key: "rules",
    label: "Rule book",
    href: "/rules",
    icon: ScrollText,
    group: "Company",
    fixed: "open",
  },
  {
    key: "planning",
    label: "Planning",
    href: "/planning",
    icon: CalendarRange,
    group: "Company",
  },
  {
    key: "finances",
    label: "Finances",
    href: "/finances",
    icon: Wallet,
    group: "Company",
  },
  {
    key: "portfolio",
    label: "Portfolio",
    href: "/portfolio",
    icon: Images,
    group: "Company",
  },
  {
    key: "documents",
    label: "Documents",
    href: "/documents",
    icon: Files,
    group: "Company",
  },
  {
    key: "confidential",
    label: "Confidential",
    href: "/confidential",
    icon: LockKeyhole,
    group: "Company",
    fixed: "owner",
  },
  {
    key: "employees",
    label: "Employees",
    href: "/employees",
    icon: IdCard,
    group: "Employees",
    fixed: "owner",
  },
  {
    key: "attendance",
    label: "Attendance",
    href: "/attendance",
    icon: CalendarCheck,
    group: "Employees",
    fixed: "open",
  },
  {
    key: "performance",
    label: "Performance",
    href: "/performance",
    icon: ChartNoAxesColumn,
    group: "Employees",
    fixed: "open",
    team: "Performance of the team",
  },
  {
    key: "hiring",
    label: "Hiring",
    href: "/hiring",
    icon: UserPlus,
    group: "Employees",
    fixed: "owner",
  },
  {
    key: "chat",
    label: "Team chat",
    href: "/chat",
    icon: MessagesSquare,
    topBar: true,
  },
  {
    key: "sales_today",
    label: "Alerts",
    href: "/sales",
    icon: Siren,
    group: "Sales",
    exact: true,
  },
  {
    key: "sales_warm",
    label: "Warm leads",
    href: "/sales/warm",
    icon: Flame,
    group: "Sales",
  },
  {
    key: "sales_campaigns",
    label: "Campaigns",
    href: "/sales/campaigns",
    icon: Megaphone,
    group: "Sales",
    also: "/sales/people/",
  },
  {
    key: "sales_pipeline",
    label: "Pipeline",
    href: "/sales/pipeline",
    icon: KanbanSquare,
    group: "Sales",
  },
  {
    key: "sales_meetings",
    label: "Meetings",
    href: "/sales/meetings",
    icon: Handshake,
    group: "Sales",
  },
  {
    key: "sales_calendar",
    label: "Calendar",
    href: "/sales/calendar",
    icon: CalendarDays,
    group: "Sales",
  },
  {
    key: "sales_jobs",
    label: "Jobs",
    href: "/sales/jobs",
    icon: BriefcaseBusiness,
    group: "Sales",
  },
];

export const GIVEN_TABS = TABS.filter((tab) => !tab.fixed);

// Accounts stay with the Super Admin, so Team is not in here.
const ADMIN_TABS = TABS.filter(
  (tab) => tab.team || (tab.fixed !== "open" && tab.key !== "team"),
);

// The tabs that can be ticked for someone with this role.
export const tabsToGive = (role: TeamRole) =>
  role === "admin" ? ADMIN_TABS : GIVEN_TABS;

const allOf = (tabs: Tab[]): TabAccess =>
  Object.fromEntries(tabs.map((tab) => [tab.key, "write"]));

export const ADMIN_START = allOf(ADMIN_TABS);

export function readTabAccess(role: TeamRole, value: unknown): TabAccess {
  if (!value || typeof value !== "object") return {};
  const access: TabAccess = {};
  for (const { key, fixed } of tabsToGive(role)) {
    const level = (value as Record<string, unknown>)[key];
    if (level === "read" || level === "write")
      access[key] = fixed ? "write" : level;
  }
  return access;
}

// What someone can open: the Super Admin everything, others what is saved.
export const tabsOf = (role: TeamRole, saved: unknown) =>
  role === "owner" ? allOf(TABS) : readTabAccess(role, saved);

// campaignAccess: given one or more hiring campaigns without the Hiring tab,
// so Hiring opens for them with only those campaigns.
type Person = { tabs: TabAccess; campaignAccess?: boolean };

export function canSee(person: Person, key: string) {
  return (
    TABS.find((tab) => tab.key === key)?.fixed === "open" ||
    Boolean(person.tabs[key]) ||
    (key === "hiring" && Boolean(person.campaignAccess))
  );
}

// Someone with only their own part of a tab does not see the whole team in it.
export const seesTeam = (person: Person, key: string) =>
  Boolean(person.tabs[key]);

export function canChange(person: Person, key: string) {
  return person.tabs[key] === "write";
}

export const isSalesTab = (key: string) => key.startsWith("sales_");

export function canSeeSales(person: Person) {
  return Object.keys(person.tabs).some(isSalesTab);
}

export function canChangeSales(person: Person) {
  return Object.entries(person.tabs).some(
    ([key, level]) => isSalesTab(key) && level === "write",
  );
}

export function isTabPath(tab: Tab, pathname: string) {
  return (
    pathname === tab.href ||
    (!tab.exact && pathname.startsWith(`${tab.href}/`)) ||
    Boolean(tab.also && pathname.startsWith(tab.also))
  );
}

export function canChangePath(person: Person, pathname: string) {
  // Every Sales tab opens these, so any Sales tab with Write is enough.
  if (/^\/sales\/(people|meetings|import|settings)(\/|$)/.test(pathname))
    return canChangeSales(person);
  const tab = TABS.find((item) => isTabPath(item, pathname));
  return !tab || Boolean(tab.fixed) || canChange(person, tab.key);
}
