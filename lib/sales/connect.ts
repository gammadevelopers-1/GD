export const GOOGLE_STATE_COOKIE = "gd_sales_google";

export const CONNECT_MESSAGES = {
  connected: "Google Calendar is connected.",
  refused: "Google Calendar was not connected.",
  expired: "That took too long. Press Connect again.",
  "no-key": "CREDENTIAL_ENCRYPTION_KEYS is not set on the server.",
  "no-google":
    "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not set on the server.",
  failed: "Google did not finish the connection. Try again.",
} as const;

export type ConnectMessage = keyof typeof CONNECT_MESSAGES;

export type ConnectBack = "calendar" | "settings";

export const connectBack = (value: string | null | undefined): ConnectBack =>
  value === "settings" ? "settings" : "calendar";

export function calendarUrl(
  origin: string,
  result: ConnectMessage,
  back: ConnectBack = "calendar",
) {
  return back === "settings"
    ? `${origin}/settings?tab=google&google=${result}`
    : `${origin}/sales/calendar?google=${result}`;
}

export const SETTINGS_TABS = ["reminders", "access"] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number];
