"use client";

import { createContext, useContext, useState } from "react";
import { Moon, Sun } from "lucide-react";

import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { SidebarProvider } from "@/components/ui/sidebar";
import { THEME_COOKIE, type Theme } from "@/lib/theme";

const ThemeContext = createContext<{
  theme: Theme;
  setTheme: (theme: Theme) => void;
}>({ theme: "dark", setTheme: () => {} });

export function ShellFrame({
  defaultTheme,
  defaultOpen,
  children,
}: {
  defaultTheme: Theme;
  defaultOpen: boolean;
  children: React.ReactNode;
}) {
  const [theme, setTheme] = useState(defaultTheme);

  return (
    <ThemeContext value={{ theme, setTheme }}>
      <SidebarProvider
        defaultOpen={defaultOpen}
        data-theme={theme}
        className="admin-shell bg-background"
        style={{ "--sidebar-width": "15rem" } as React.CSSProperties}
      >
        {children}
      </SidebarProvider>
    </ThemeContext>
  );
}

export function ThemeItem({ className }: { className?: string }) {
  const { theme, setTheme } = useContext(ThemeContext);
  const next = theme === "dark" ? "light" : "dark";

  return (
    <DropdownMenuItem
      className={className}
      onSelect={() => {
        document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
        setTheme(next);
      }}
    >
      {next === "light" ? <Sun /> : <Moon />}
      {next === "light" ? "Light mode" : "Dark mode"}
    </DropdownMenuItem>
  );
}
