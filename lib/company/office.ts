export type Reader = {
  id: string;
  name: string;
  photo: string | null;
  readAt: string;
};

export type AnnouncementTo = {
  team: boolean;
  clients: boolean;
  // Picked one by one, by account.
  people: string[];
};

export type Announcement = {
  id: string;
  body: string;
  createdAt: string;
  startsOn: string;
  // null: 30 days.
  endsOn: string | null;
  edited: boolean;
  to: AnnouncementTo;
  // First to read comes first. The writer is not counted.
  readers: Reader[];
  total: number;
};

export type AnnouncementPerson = {
  id: string;
  name: string;
  photo: string | null;
  client: boolean;
};

export const ANNOUNCEMENT_MAX = 2000;

export type ConfidentialItem = {
  id: string;
  title: string;
  tags: string[];
};
