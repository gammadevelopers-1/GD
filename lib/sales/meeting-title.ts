export const TITLE_MAX = 200;

export const meetingTitle = (company: string) =>
  company.trim() ? `GD x ${company.trim()}` : "";
