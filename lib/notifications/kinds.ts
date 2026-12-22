export const BELL_KINDS = [
  "sales_meeting",
  "sales_meeting_soon",
  "sales_notes_due",
  "sales_step",
  "sales_follow_up",
  "task_chat",
  "task_people",
] as const;

// Team chat shows a count in the sidebar, so it stays out of the bell list.
export const NEEDED_KINDS = [...BELL_KINDS, "team_chat"] as const;

export type NotificationKind = (typeof NEEDED_KINDS)[number];
