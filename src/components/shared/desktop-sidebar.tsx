"use client";

import { useSyncExternalStore } from "react";
import { ChevronsLeft, ChevronsRight, Search } from "lucide-react";
import type { Capability } from "@/lib/auth/viewer";
import { BrandLockup, BrandMark } from "./brand";
import { SidebarNav } from "./sidebar-nav";

const COLLAPSED_STORAGE_KEY = "tms:sidebar:collapsed";
const collapsedListeners = new Set<() => void>();

function subscribeCollapsed(listener: () => void) {
  collapsedListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === COLLAPSED_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    collapsedListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getCollapsedSnapshot() {
  try {
    return window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function toggleCollapsedStorage() {
  const next = !getCollapsedSnapshot();
  try {
    window.localStorage.setItem(COLLAPSED_STORAGE_KEY, next ? "1" : "0");
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
  for (const listener of collapsedListeners) listener();
}

function openCommandPalette() {
  window.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "k",
      metaKey: true,
      bubbles: true,
    }),
  );
}

export function DesktopSidebar({
  permissions,
  username,
  posKiosk = false,
  unreadNotifications = 0,
}: {
  permissions: Capability[];
  username: string;
  posKiosk?: boolean;
  unreadNotifications?: number;
}) {
  const collapsed = useSyncExternalStore(
    subscribeCollapsed,
    getCollapsedSnapshot,
    () => false,
  );

  return (
    <aside
      className={`border-border bg-surface sticky top-0 hidden h-screen shrink-0 flex-col border-r transition-[width] duration-200 lg:flex ${
        collapsed ? "w-16" : "w-[248px]"
      }`}
    >
      <div
        className={`border-border flex h-14 items-center border-b ${
          collapsed ? "justify-between px-1.5" : "gap-2 px-3"
        }`}
      >
        {collapsed ? (
          <BrandMark className="text-foreground size-6 shrink-0" />
        ) : (
          <BrandLockup className="flex-1" />
        )}
        <button
          type="button"
          onClick={toggleCollapsedStorage}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={`text-muted-foreground hover:bg-surface-muted hover:text-foreground grid shrink-0 place-items-center rounded-md transition-colors ${
            collapsed ? "size-6" : "size-7"
          }`}
        >
          {collapsed ? (
            <ChevronsRight className="size-4" aria-hidden />
          ) : (
            <ChevronsLeft className="size-4" aria-hidden />
          )}
        </button>
      </div>

      <div className={collapsed ? "px-2 pt-3" : "px-3 pt-3"}>
        <button
          type="button"
          onClick={openCommandPalette}
          title={collapsed ? "Quick jump (⌘K)" : undefined}
          className={`border-border bg-surface-muted/60 text-muted-foreground hover:bg-surface-muted hover:text-foreground flex w-full items-center rounded-md border py-1.5 text-[12px] transition-colors ${
            collapsed ? "justify-center px-0" : "justify-between px-2.5"
          }`}
        >
          <span className="flex items-center gap-2">
            <Search className="size-3.5 shrink-0" aria-hidden />
            <span className={collapsed ? "sr-only" : undefined}>
              Quick jump…
            </span>
          </span>
          {!collapsed ? (
            <kbd className="border-border bg-surface text-muted-foreground rounded border px-1 py-0.5 font-mono text-[10px]">
              ⌘K
            </kbd>
          ) : null}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-4">
        <SidebarNav
          permissions={permissions}
          collapsed={collapsed}
          posKiosk={posKiosk}
          unreadNotifications={unreadNotifications}
        />
      </div>

      {!collapsed ? (
        <div className="border-border border-t px-4 py-3">
          <p className="text-muted-foreground truncate text-[11px]">
            Signed in as @{username}
          </p>
        </div>
      ) : null}
    </aside>
  );
}
