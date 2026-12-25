"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BellRing, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { hapticNotification } from "@/lib/native/haptics";

type LiveToast = {
  id: string;
  title: string;
  body: string | null;
  href: string | null;
};

function playNotificationChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1174.66, now + 0.09);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);
    window.setTimeout(() => void ctx.close(), 350);
  } catch {
    // Ignore when audio autoplay is blocked.
  }
}

export function RealtimeNotifications({
  userId,
  enabled = true,
}: {
  userId: string;
  enabled?: boolean;
}) {
  const router = useRouter();
  const [toast, setToast] = useState<LiveToast | null>(null);

  useEffect(() => {
    if (!enabled || !userId) return;

    const supabase = createClient();
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const row = payload.new as {
            id?: string;
            title?: string;
            body?: string | null;
            href?: string | null;
          };
          if (!row?.title) return;
          setToast({
            id: row.id ?? String(Date.now()),
            title: row.title,
            body: row.body ?? null,
            href: row.href ?? null,
          });
          playNotificationChime();
          hapticNotification("warning");
          router.refresh();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [enabled, router, userId]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 8000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-border bg-surface shadow-raised fixed right-4 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-4 z-50 rounded-xl border p-3.5 sm:top-16 sm:right-6 sm:bottom-auto sm:left-auto sm:w-96"
    >
      <div className="flex items-start gap-3">
        <span className="bg-accent-soft text-accent mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg">
          <BellRing className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] leading-snug font-semibold">
            {toast.title}
          </p>
          {toast.body ? (
            <p className="text-muted-foreground mt-0.5 line-clamp-2 text-[12px]">
              {toast.body}
            </p>
          ) : null}
          <div className="mt-2 flex items-center gap-3">
            <Link
              href={toast.href || "/notifications"}
              onClick={() => setToast(null)}
              className="text-accent text-[12px] font-medium hover:underline"
            >
              Open →
            </Link>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-muted-foreground hover:text-foreground text-[12px]"
            >
              Dismiss
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setToast(null)}
          aria-label="Close notification"
          className="text-muted-foreground hover:text-foreground rounded p-1"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>
    </div>
  );
}
