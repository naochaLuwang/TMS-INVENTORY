"use client";

import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";
import { Moon, Sun } from "lucide-react";
import { THEME_STORAGE_KEY } from "@/lib/theme";
import { hapticImpact } from "@/lib/native/haptics";

export function syncNativeStatusBar(isDark: boolean) {
  if (!Capacitor.isNativePlatform()) return;
  try {
    void StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
    void StatusBar.setBackgroundColor({
      color: isDark ? "#131b2c" : "#ffffff",
    });
  } catch {
    // Ignore if StatusBar plugin is unavailable.
  }
}

/**
 * Flips the `dark` class on <html> and remembers the choice. Both icons render;
 * the `dark:` variant shows the one for the next theme, so no state is needed.
 */
export function ThemeToggle({
  className = "",
  variant = "icon",
}: {
  className?: string;
  variant?: "icon" | "row";
}) {
  function toggle() {
    hapticImpact("light");
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    syncNativeStatusBar(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next ? "dark" : "light");
    } catch {
      // Storage can be blocked; the choice then lasts for this page only.
    }
  }

  if (variant === "row") {
    return (
      <button
        type="button"
        onClick={toggle}
        aria-label="Toggle light and dark mode"
        className={`border-border bg-surface-muted/60 hover:bg-surface-muted flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-[13px] font-medium transition-transform active:scale-[0.98] ${className}`}
      >
        <span className="flex items-center gap-2.5">
          <Moon
            className="text-muted-foreground size-4 dark:hidden"
            aria-hidden
          />
          <Sun
            className="text-muted-foreground hidden size-4 dark:block"
            aria-hidden
          />
          <span>Appearance</span>
        </span>
        <span className="text-muted-foreground text-[12px]">
          <span className="dark:hidden">Light mode</span>
          <span className="hidden dark:inline">Dark mode</span>
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Toggle light and dark mode"
      title="Toggle light and dark mode"
      className={`border-border text-muted-foreground hover:text-foreground grid size-8 shrink-0 place-items-center rounded-md border transition-colors active:scale-95 ${className}`}
    >
      <Moon className="size-4 dark:hidden" aria-hidden />
      <Sun className="hidden size-4 dark:block" aria-hidden />
    </button>
  );
}
