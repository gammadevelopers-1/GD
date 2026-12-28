export type ClientMeeting = {
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  startsAt: string;
  endsAt: string;
  hostId: string | null;
  hostName: string;
  link: string;
  note: string;
};

export type MeetingDraft = {
  title: string;
  startsAt: string;
  endsAt: string;
  hostId: string;
  link: string;
  note: string;
};

export const MEETING_LENGTHS = [15, 30, 45, 60, 90, 120];

// The team picks times in this zone.
export const TEAM_ZONE = "Asia/Karachi";
