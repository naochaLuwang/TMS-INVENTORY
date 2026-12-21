"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock, LockKeyhole, ShieldCheck, X } from "lucide-react";
import {
  lockManagerElevationAction,
  unlockManagerElevationAction,
} from "@/modules/auth/elevation-actions";
import { inputClass, primaryButtonClass } from "./form";

export function ManagerUnlockControl({
  active,
  expiresAt,
  alreadyHasManagerAccess,
}: {
  active: boolean;
  expiresAt: string | null;
  alreadyHasManagerAccess: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [pending, startTransition] = useTransition();

  const minsLeft =
    active && expiresAt
      ? Math.max(0, Math.ceil((new Date(expiresAt).getTime() - nowMs) / 60000))
      : 0;

  useEffect(() => {
    if (!active || !expiresAt) return;
    const expiryMs = new Date(expiresAt).getTime();
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= expiryMs) {
        router.refresh();
      }
    }, 30000);
    return () => window.clearInterval(id);
  }, [active, expiresAt, router]);

  if (active) {
    return (
      <div className="border-warning/40 bg-warning-soft/60 text-warning inline-flex h-8 items-center gap-1.5 rounded-md border px-2 text-[12px] font-medium">
        <ShieldCheck className="size-3.5 shrink-0" aria-hidden />
        <span className="hidden sm:inline">Manager ({minsLeft}m)</span>
        <span className="sm:hidden">{minsLeft}m</span>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            startTransition(async () => {
              await lockManagerElevationAction();
              router.refresh();
            });
          }}
          title="Lock manager access now"
          className="hover:bg-warning/20 ml-0.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold transition-colors"
        >
          <Lock className="size-3" aria-hidden />
          <span>Lock</span>
        </button>
      </div>
    );
  }

  if (alreadyHasManagerAccess) return null;

  function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await unlockManagerElevationAction(passcode);
      if (res.error) {
        setError(res.error);
        return;
      }
      setPasscode("");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setPasscode("");
          setOpen(true);
        }}
        className="border-border text-muted-foreground hover:text-foreground inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors"
        title="Unlock branch manager permissions for 1 hour"
      >
        <LockKeyhole className="size-3.5" aria-hidden />
        <span className="hidden md:inline">Manager unlock</span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="manager-unlock-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="bg-surface border-border shadow-card w-full max-w-sm rounded-lg border p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="manager-unlock-title"
                  className="text-[15px] font-semibold"
                >
                  Unlock Manager Access
                </h2>
                <p className="text-muted-foreground mt-0.5 text-[12px]">
                  Grants Branch Manager permissions for 1 hour. Admin console
                  stays locked.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="text-muted-foreground hover:text-foreground rounded p-1"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            <form onSubmit={handleUnlock} className="mt-4 space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor="manager-unlock-passcode"
                  className="text-muted-foreground text-[11px] font-medium tracking-[0.06em] uppercase"
                >
                  Manager passcode
                </label>
                <input
                  id="manager-unlock-passcode"
                  type="password"
                  autoFocus
                  autoComplete="off"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter passcode"
                  required
                  className={inputClass}
                />
              </div>

              {error ? (
                <p className="text-danger text-[12px]">{error}</p>
              ) : null}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="border-border hover:bg-surface-muted rounded-md border px-3 py-1.5 text-[12.5px] font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pending || !passcode.trim()}
                  className={primaryButtonClass}
                >
                  {pending ? "Unlocking…" : "Unlock for 1 hour"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
