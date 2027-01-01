export const BELL_KINDS = [
  "sales_meeting",
  "sales_meeting_soon",
  "sales_notes_due",
  "sales_step",
  "sales_follow_up",
  "task_chat",
  "task_people",
  "channel_people",
  "announcement",
  "contract",
  "client_meeting",
  "client_file",
  "client_payment",
  "performance",
  "hiring_application",
  "hiring_booking",
  "hiring_mail",
] as const;

// Team chat and channels show a count on the chat button, so they stay out of the bell list.
export const NEEDED_KINDS = [
  ...BELL_KINDS,
  "team_chat",
  "channel_chat",
] as const;

// Everyone can get these, whatever tabs they have. Clients get only these.
export const OPEN_KINDS: readonly string[] = [
  "channel_chat",
  "channel_people",
  "announcement",
  "contract",
  "client_meeting",
  "client_file",
  "client_payment",
  "performance",
];

export type NotificationKind = (typeof NEEDED_KINDS)[number];
