"use client";

import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { hapticImpact, hapticNotification } from "@/lib/native/haptics";

const THRESHOLD = 68;
const MAX_PULL = 96;

export function PullToRefresh({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pullY, setPullY] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const startYRef = useRef<number | null>(null);
  const activeRef = useRef(false);
  const crossedRef = useRef(false);

  function onTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    if (refreshing || event.touches.length !== 1) return;
    if (window.scrollY > 2) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('[role="dialog"], input, textarea, select')) return;

    startYRef.current = event.touches[0].clientY;
    activeRef.current = true;
    crossedRef.current = false;
  }

  function onTouchMove(event: React.TouchEvent<HTMLDivElement>) {
    if (!activeRef.current || startYRef.current === null || refreshing) return;
    if (window.scrollY > 2) {
      activeRef.current = false;
      setPullY(0);
      return;
    }

    const delta = event.touches[0].clientY - startYRef.current;
    if (delta <= 0) {
      setPullY(0);
      return;
    }

    // Dampen pull distance so it feels springy like native Android/iOS.
    const nextPull = Math.min(MAX_PULL, Math.round(delta * 0.45));
    setPullY(nextPull);

    if (nextPull >= THRESHOLD && !crossedRef.current) {
      crossedRef.current = true;
      hapticImpact("medium");
    } else if (nextPull < THRESHOLD) {
      crossedRef.current = false;
    }
  }

  function onTouchEnd() {
    if (!activeRef.current) return;
    activeRef.current = false;
    startYRef.current = null;

    if (pullY >= THRESHOLD && !refreshing) {
      setRefreshing(true);
      setPullY(52);
      router.refresh();
      window.setTimeout(() => {
        hapticNotification("success");
        setRefreshing(false);
        setPullY(0);
      }, 650);
    } else {
      setPullY(0);
    }
  }

  const progress = Math.min(1, pullY / THRESHOLD);

  return (
    <div
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
      className="relative flex-1"
    >
      {pullY > 8 || refreshing ? (
        <div
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 top-[calc(3.75rem+env(safe-area-inset-top))] z-30 flex justify-center lg:hidden"
          style={{
            transform: `translateY(${Math.max(0, pullY - 24)}px)`,
            opacity: refreshing ? 1 : progress,
          }}
        >
          <span className="border-border bg-surface text-foreground shadow-raised inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12px] font-medium">
            <RefreshCw
              className={`text-accent size-3.5 ${refreshing ? "animate-spin" : ""}`}
              style={
                refreshing
                  ? undefined
                  : { transform: `rotate(${Math.round(progress * 240)}deg)` }
              }
              aria-hidden
            />
            {refreshing
              ? "Refreshing…"
              : pullY >= THRESHOLD
                ? "Release to refresh"
                : "Pull to refresh"}
          </span>
        </div>
      ) : null}
      {children}
    </div>
  );
}
