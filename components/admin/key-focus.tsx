"use client";

import { useEffect } from "react";

export function KeyFocus() {
  useEffect(() => {
    const root = document.documentElement;
    const on = (event: KeyboardEvent) => {
      if (event.key === "Tab") root.dataset.keys = "on";
    };
    const off = () => delete root.dataset.keys;
    window.addEventListener("keydown", on, true);
    window.addEventListener("pointerdown", off, true);
    return () => {
      window.removeEventListener("keydown", on, true);
      window.removeEventListener("pointerdown", off, true);
      off();
    };
  }, []);
  return null;
}
