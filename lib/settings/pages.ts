export type Setting = {
  group: string;
  title: string;
  text: string;
  tab?:
    | "security"
    | "sessions"
    | "notifications"
    | "app"
    | "google"
    | "meeting-emails"
    | "follow-ups"
    | "people"
    | "employees"
    | "report";
  href?: string;
  // A tab they must have. "sales" also needs the setup right.
  needs?: "team" | "employees" | "sales";
};

export const SETTINGS: Setting[] = [
  {
    group: "Your account",
    title: "Profile",
    text: "Your picture, name and email.",
    href: "/profile",
  },
  {
    group: "Your account",
    title: "Password",
    text: "Change your password or get a link by email.",
    tab: "security",
  },
  {
    group: "Your account",
    title: "Your devices",
    text: "See where you are signed in and sign out.",
    tab: "sessions",
  },
  {
    group: "This device",
    title: "Notifications",
    text: "Get told about tasks, chats and meetings.",
    tab: "notifications",
  },
  {
    group: "This device",
    title: "App",
    text: "Install the portal on your phone or laptop.",
    tab: "app",
  },
  {
    group: "Sales",
    title: "Google Calendar",
    text: "The calendar that meetings are booked on.",
    tab: "google",
    needs: "sales",
  },
  {
    group: "Sales",
    title: "Meeting emails",
    text: "Who gets an email when a meeting is booked.",
    tab: "meeting-emails",
    needs: "sales",
  },
  {
    group: "Sales",
    title: "Follow up days",
    text: "How many days after a meeting to follow up.",
    tab: "follow-ups",
    needs: "sales",
  },
  {
    group: "Team",
    title: "Leaves and salary date",
    text: "Leaves for everyone, the salary date and working days.",
    tab: "employees",
    needs: "employees",
  },
  {
    group: "Team",
    title: "Weekly report",
    text: "The day and time the performance report goes out.",
    tab: "report",
    needs: "team",
  },
  {
    group: "Team",
    title: "Signed in people",
    text: "Every device the team is signed in on.",
    tab: "people",
    needs: "team",
  },
];
