import type { Interval } from "@/lib/booking/schedule";
import type { RoleKind, Stage, Temperature } from "@/lib/sales/stages";
import type { Asked, Deal } from "@/lib/sales/result";

export type SalesAccess = {
  use: boolean;
  write: boolean;
  setup: boolean;
  review: boolean;
  owner: boolean;
};

export type SalesSettings = {
  hostId: string | null;
  host: string;
  timezone: string;
  dayFrom: string;
  dayTo: string;
  workDays: number[];
  callMinutes: number;
  remindMinutes: number;
  digestTime: string;
  messageGapDays: number;
  maxMessages: number;
  jobsRanAt: string | null;
  notifyEmails: string[];
  followDays?: number[];
};

export type GoogleStatus = {
  email: string;
  connectedAt: string;
  lastOkAt: string | null;
  lastError: string | null;
} | null;

export type LinkedinProfile = {
  id: string;
  name: string;
  linkedinUrl: string | null;
  region: string;
  industry: string;
  offer: string;
  color: number;
  archived: boolean;
};

export type Campaign = {
  id: string;
  name: string;
  profileId: string | null;
  archived: boolean;
};

export type ImportMatch = {
  url: string;
  // Empty when the lead is with someone else, then only contact says who has it.
  id: string | null;
  fullName: string;
  company: string;
  campaign: string | null;
  stage: Stage | null;
  contact?: string;
};

export type CampaignRow = {
  id: string;
  name: string;
  profileName: string;
  leads: number;
  contacted?: number;
  replied?: number;
  missed?: number;
  members?: string[];
  profiles?: CampaignProfile[];
  archived: boolean;
};

export type StageCounts = Partial<Record<Stage, number>>;

export type LeadList = {
  total: number;
  dormant: number;
  // Every stage, also when the list shows only one of them.
  stages: StageCounts;
  rows: Person[];
};

export type CampaignProfile = {
  id: string;
  name: string;
  color: number;
  leads: number;
};

export type SalesMember = { id: string; name: string };

export type SalesOptions = {
  today: string;
  settings: SalesSettings;
  google: GoogleStatus;
  profiles: LinkedinProfile[];
  campaigns: Campaign[];
  team: SalesMember[];
};

// A label on the lead, not a stage.
export type Flag = "no_show" | "rescheduled" | null;

export type LeadCard = {
  id: string;
  fullName: string;
  company: string;
  jobTitle: string;
  roleKind: RoleKind | null;
  linkedinUrl: string;
  stage: Stage;
  stageAt: string;
  temperature: Temperature;
  profile: string | null;
  campaign: string | null;
  owner: string | null;
  requestSentOn: string | null;
  connectedOn: string | null;
  messageNumber: number;
  nextMessageOn: string | null;
  replySummary: string;
  proposalUrl: string | null;
  wonService: string | null;
  wonValue: number | null;
  wonCurrency: string | null;
  lostReason: string | null;
  revisitOn: string | null;
  createdAt: string;
  nextStepOn: string | null;
  nextStepKind?: StepKind | null;
  nextStep?: {
    id: string;
    title: string;
    owner: string | null;
    dueOn: string | null;
    kind: StepKind;
  } | null;
  flag?: Flag;
  misses?: number;
  meeting: ({ id: string } & Interval) | null;
};

export type Person = LeadCard & {
  chatUrl: string | null;
  email: string | null;
  phone: string | null;
  location: string;
  timezone: string | null;
  background: string;
  reason: string;
  offered: string;
  companyLinkedinUrl?: string;
  companyWebsite?: string;
  callPrep?: string;
  starred?: boolean;
  starBy?: string | null;
  starChangedAt?: string | null;
  profileId: string | null;
  campaignId: string | null;
  ownerId: string | null;
  lastMessageOn: string | null;
  proposalSentOn: string | null;
  wonOn: string | null;
  lostOn: string | null;
  missing: string | null;
  shareToken?: string | null;
  warm?: boolean;
};

export type WarmLead = Person & {
  lastMeeting: { id: string; startsAt: string } | null;
  next: Step | null;
};

export type CallContext = {
  fullName: string;
  linkedinUrl: string;
  chatUrl: string | null;
  company: string;
  roleKind: RoleKind | null;
  jobTitle: string;
  background: string;
  reason: string;
  replySummary: string;
  offered: string;
};

export type CallStatus = "booked" | "done" | "no_show" | "cancelled";

export type Call = Interval & {
  id: string;
  personId: string;
  title?: string;
  status: CallStatus;
  host: string | null;
  bookedBy: string | null;
  context: CallContext;
  brief?: unknown;
  briefRev?: number;
  briefBy?: string | null;
  briefAt?: string | null;
  notes: string;
  outcome: Temperature | null;
  savedAt: string | null;
  savedBy: string | null;
  cancelReason: string | null;
  meetUrl: string | null;
  googleLink: string | null;
  googleEventId?: string | null;
  // Booked in Google Calendar first, then linked to the lead.
  linked?: boolean;
  syncState: "off" | "synced" | "failed";
  syncError: string | null;
  shareToken?: string | null;
  name: string;
  company: string;
  temperature: Temperature;
  timezone: string | null;
  email: string | null;
  stage?: Stage;
  alsoTold?: string[];
  hostId?: string | null;
  bookedById?: string | null;
  // What was filled in after the meeting.
  kind?: Deal | null;
  discussed?: unknown;
  needs?: string;
  asked?: Asked[];
  askedOther?: string;
  sendTo?: string | null;
  videoUrl?: string | null;
  resultAt?: string | null;
  resultBy?: string | null;
  canFill?: boolean;
  movedFrom?: string | null;
  flag?: Flag;
  misses?: number;
};

export type StepKind =
  "task" | "follow_up" | "send" | "rebook" | "check_in" | "reminder";

export type Step = {
  id: string;
  personId: string;
  meetingId: string | null;
  title: string;
  side: "ours" | "theirs";
  ownerId: string | null;
  owner: string | null;
  dueOn: string | null;
  doneAt: string | null;
  name: string;
  company: string;
  kind?: StepKind;
  number?: number | null;
  parentId?: string | null;
  parent?: string | null;
  item?: Asked | null;
  sendTo?: string | null;
  remindAt?: string | null;
};

// ask: nothing is planned for this lead any more, so ask what is next.
export type Ticked = { next: Step | null; last: boolean; ask?: boolean };

export type LeadEvent = {
  id: number;
  kind: string;
  title: string;
  body: string | null;
  by: string | null;
  at: string;
  meetingId: string | null;
};

export type SalesFile = {
  id: string;
  meetingId: string | null;
  direction: "received" | "sent";
  name: string;
  url: string | null;
  path?: string | null;
  sizeBytes: number | null;
  mimeType: string | null;
  addedBy: string | null;
  createdAt: string;
};

export type PersonPage = {
  person: Person;
  meetings: Call[];
  steps: Step[];
  files: SalesFile[];
  notes: unknown;
  notesRev?: number;
  notesBy?: string | null;
  notesAt?: string | null;
  events?: LeadEvent[];
};

// Someone saved newer text than the one this page was opened with.
export type Newer = {
  by: string | null;
  mine: boolean;
  at: string | null;
  doc: unknown;
};

export type Written = { rev: number; newer?: Newer };

export type SharedBrief = Interval & {
  id: string;
  status: CallStatus;
  host: string | null;
  meetUrl: string | null;
  brief: unknown;
  name: string;
  company: string;
  roleKind: RoleKind | null;
  jobTitle: string;
  leadTimezone: string | null;
  timezone: string;
};

export type SharedNotes = {
  id: string;
  name: string;
  company: string;
  roleKind: RoleKind | null;
  jobTitle: string;
  location: string;
  notes: unknown;
  replySummary: string;
  callPrep: string;
  fileCount: number;
  meeting: (Interval & { host: string | null }) | null;
  timezone: string;
};

export type CallPage = {
  meeting: Call;
  person: Person;
  notes: unknown;
  transcript: unknown;
  transcriptRev?: number;
  transcriptBy?: string | null;
  transcriptAt?: string | null;
  steps: Step[];
  files: SalesFile[];
};

export type CalendarWeek = {
  meetings: Call[];
  steps?: Step[];
  busy: Interval[];
  // Meetings of others: they block the time, nothing more is shown.
  hidden?: ({ eventId: string | null } & Interval)[];
};

export type TodayData = {
  meetings: Call[];
  results: Call[];
  steps: Step[];
  messages: LeadCard[];
  messagesTotal: number;
};

export type SoonMeeting = Interval & {
  id: string;
  name: string;
  mine: boolean;
  canFill?: boolean;
  later?: string | null;
};

export type Soon = {
  timezone: string;
  remindMinutes: number;
  meetings: SoonMeeting[];
  // How many meetings wait for something on the Meetings page.
  action?: number;
};

export type MeetingNeed = "result" | "next_step" | "due";

export type MeetingRow = Omit<Call, "context" | "brief" | "discussed"> & {
  needsNow: MeetingNeed | null;
  campaign: string | null;
  next: Step | null;
};

export type MeetingTab = "action" | "upcoming" | "no_show" | "all";

export type MeetingList = {
  counts: Record<MeetingTab, number>;
  total: number;
  rows: MeetingRow[];
};

export type Board = Partial<
  Record<Stage, { total: number; cards: LeadCard[] }>
>;

export type SalesDashboard = {
  funnel: { id: string | null; name: string | null; reached: number[] }[];
  meetings: {
    booked: number;
    held: number;
    noShow: number;
    upcoming: number;
    notesDue: number;
  };
  weeks: { startsOn: string; held: number; noShow: number }[];
  proposals: number;
  wins: {
    id: string;
    fullName: string;
    company: string;
    service: string;
    value: number;
    currency: string;
    wonOn: string;
    profile: string | null;
  }[];
  overdueSteps: number;
};

export type ImportRun = {
  id: string;
  fileName: string;
  added: number;
  skipped: number;
  by: string | null;
  createdAt: string;
};

export type AccessRow = {
  id: string;
  name: string;
  jobTitle: string | null;
  owner: boolean;
  use: boolean;
  setup: boolean;
  review: boolean;
};

export type GoogleItem = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  free: boolean;
  link: string | null;
  meetUrl: string | null;
  canMove: boolean;
  hidden?: boolean;
  guests?: string[];
};

export type LinkOption = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  guests: string[];
  score: number;
  linked: { meetingId: string; personId: string; name: string } | null;
};
