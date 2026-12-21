"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, KeyRound, RefreshCw } from "lucide-react";
import type { ManagerPasscodeInfo } from "@/modules/staff/server";
import {
  rotateManagerPasscodeAction,
  setManagerPasscodeAction,
} from "@/modules/auth/elevation-actions";
import {
  inputClass,
  primaryButtonClass,
  selectClass,
} from "@/components/shared/form";

export function ManagerPasscodeCard({
  locations,
  passcodes,
}: {
  locations: { id: string; code: string; name: string }[];
  passcodes: ManagerPasscodeInfo[];
}) {
  const router = useRouter();
  const [locationId, setLocationId] = useState<string>("global");
  const [passcode, setPasscode] = useState("");
  const [copiedScope, setCopiedScope] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  const locNameById = new Map(
    locations.map((l) => [l.id, `${l.code} · ${l.name}`]),
  );

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const res = await setManagerPasscodeAction({
        locationId: locationId === "global" ? null : locationId,
        passcode,
      });
      if (res.error) {
        setMessage({ type: "err", text: res.error });
        return;
      }
      setPasscode("");
      setMessage({
        type: "ok",
        text: "Passcode saved. It will auto-rotate after the next unlock.",
      });
      router.refresh();
    });
  }

  function handleRotate(targetLocId: string | null) {
    setMessage(null);
    startTransition(async () => {
      const res = await rotateManagerPasscodeAction(targetLocId);
      if (res.error) {
        setMessage({ type: "err", text: res.error });
        return;
      }
      setMessage({
        type: "ok",
        text: `Rotated to ${res.passcode ?? "a new 6-digit code"}.`,
      });
      router.refresh();
    });
  }

  function handleCopy(scope: string, code: string) {
    void navigator.clipboard.writeText(code);
    setCopiedScope(scope);
    window.setTimeout(() => setCopiedScope(null), 1500);
  }

  return (
    <div className="divide-border divide-y">
      {passcodes.length > 0 ? (
        <div className="space-y-2 px-4 py-3.5 sm:px-5">
          <p className="text-muted-foreground text-[11px] font-medium tracking-[0.06em] uppercase">
            Active one-time passcodes (auto-rotates after every unlock)
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {passcodes.map((p) => {
              const label = p.location_id
                ? (locNameById.get(p.location_id) ?? p.scope)
                : "All locations (global)";
              const code = p.current_passcode;
              return (
                <div
                  key={p.scope}
                  className="border-border bg-surface-muted/40 flex items-center justify-between gap-3 rounded-md border px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-medium">{label}</p>
                    <p className="font-mono text-[15px] font-semibold tracking-widest">
                      {code ?? "Set / rotate to view"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {code ? (
                      <button
                        type="button"
                        onClick={() => handleCopy(p.scope, code)}
                        title="Copy passcode"
                        className="border-border bg-surface hover:bg-surface-muted inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-medium"
                      >
                        {copiedScope === p.scope ? (
                          <>
                            <Check className="text-success size-3" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="size-3" />
                            Copy
                          </>
                        )}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => handleRotate(p.location_id)}
                      title="Generate new 6-digit passcode"
                      className="border-border bg-surface hover:bg-surface-muted inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-medium"
                    >
                      <RefreshCw className="size-3" />
                      Rotate
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <form
        onSubmit={handleSave}
        className="grid gap-3 px-4 py-4 sm:grid-cols-4 sm:items-end sm:px-5"
      >
        <div className="space-y-1 sm:col-span-2">
          <label
            htmlFor="mgr-passcode-loc"
            className="text-muted-foreground text-[11px] font-medium tracking-[0.06em] uppercase"
          >
            Scope
          </label>
          <select
            id="mgr-passcode-loc"
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            className={selectClass}
          >
            <option value="global">All locations (global fallback)</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.code} · {loc.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="mgr-passcode-val"
            className="text-muted-foreground text-[11px] font-medium tracking-[0.06em] uppercase"
          >
            Custom passcode (4–32 chars)
          </label>
          <input
            id="mgr-passcode-val"
            type="password"
            autoComplete="new-password"
            minLength={4}
            maxLength={32}
            required
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="••••••"
            className={inputClass}
          />
        </div>

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={pending || passcode.trim().length < 4}
            className={`${primaryButtonClass} flex-1`}
          >
            <KeyRound className="size-4" aria-hidden />
            {pending ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              handleRotate(locationId === "global" ? null : locationId)
            }
            title="Auto-generate a random 6-digit passcode"
            className="border-border bg-surface hover:bg-surface-muted inline-flex items-center gap-1 rounded-md border px-2.5 text-[12px] font-medium"
          >
            <RefreshCw className="size-3.5" aria-hidden />
            Auto
          </button>
        </div>

        {message ? (
          <p
            className={`text-[12px] sm:col-span-4 ${
              message.type === "ok" ? "text-success" : "text-danger"
            }`}
          >
            {message.text}
          </p>
        ) : null}
      </form>
    </div>
  );
}
