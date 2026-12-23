export type Theme = "light" | "dark";

export const THEME_COOKIE = "gd_theme";

export function readTheme(value: string | undefined): Theme {
  return value === "light" ? "light" : "dark";
}
