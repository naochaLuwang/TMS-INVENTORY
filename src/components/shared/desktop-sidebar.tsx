"use client";

import { useState } from "react";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
import type { Capability } from "@/lib/auth/viewer";
import { BrandLockup, BrandMark } from "./brand";
import { SidebarNav } from "./sidebar-nav";

export function DesktopSidebar({
  permissions,
  username,
}: {
  permissions: Capability[];
  username: string;
}) {
  const [collapsed, setCollapsed] = useState(false);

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
          onClick={() => setCollapsed((value) => !value)}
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

      <div className="flex-1 overflow-y-auto py-4">
        <SidebarNav permissions={permissions} collapsed={collapsed} />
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
