"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Network } from "@capacitor/network";
import { KeepAwake } from "@capacitor-community/keep-awake";
import { WifiOff } from "lucide-react";

export function CapacitorBridge() {
  const pathname = usePathname();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let cancelled = false;
    let removeBack: (() => Promise<void>) | null = null;
    let removeNetwork: (() => Promise<void>) | null = null;

    void App.addListener("backButton", ({ canGoBack }) => {
      if (canGoBack && window.history.length > 1) {
        window.history.back();
      } else {
        void App.exitApp();
      }
    }).then((handle) => {
      if (cancelled) void handle.remove();
      else removeBack = handle.remove;
    });

    void Network.getStatus().then((status) => {
      if (!cancelled) setOffline(!status.connected);
    });

    void Network.addListener("networkStatusChange", (status) => {
      if (!cancelled) setOffline(!status.connected);
    }).then((handle) => {
      if (cancelled) void handle.remove();
      else removeNetwork = handle.remove;
    });

    return () => {
      cancelled = true;
      void removeBack?.();
      void removeNetwork?.();
    };
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const isPosCounter =
      pathname === "/pos" ||
      pathname.startsWith("/pos/display") ||
      pathname.startsWith("/pos/sales/new");

    if (isPosCounter) {
      void KeepAwake.keepAwake();
    } else {
      void KeepAwake.allowSleep();
    }
  }, [pathname]);

  if (!offline) return null;

  return (
    <div
      role="status"
      className="bg-danger flex items-center justify-between gap-3 px-4 py-2 text-[12.5px] font-medium text-white"
    >
      <span className="flex items-center gap-2">
        <WifiOff className="size-4 shrink-0" aria-hidden />
        No internet connection. Reconnect to continue saving changes.
      </span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="rounded border border-white/40 px-2.5 py-0.5 text-[11.5px] font-semibold"
      >
        Retry
      </button>
    </div>
  );
}
