"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { MonitorOff } from "lucide-react";
import {
  lockStationAction,
  unlockStationAction,
  type FormState,
} from "@/modules/pos/actions";
import type { PosStationOption } from "@/modules/pos/server";
import {
  Field,
  FormError,
  buttonLinkClass,
  primaryButtonClass,
  secondaryButtonClass,
  secondaryLinkClass,
  selectClass,
} from "@/components/shared/form";

const initialState: FormState = {};
const PIN_LENGTH = 4;

export function StationGate({
  stations,
  redirectTo,
  locationLabel,
  canManageStations = false,
}: {
  stations: PosStationOption[];
  redirectTo: string;
  locationLabel?: string;
  canManageStations?: boolean;
}) {
  const [state, action, pending] = useActionState(
    unlockStationAction,
    initialState,
  );
  const [pin, setPin] = useState<string[]>(() => Array(PIN_LENGTH).fill(""));
  const formRef = useRef<HTMLFormElement>(null);
  const inputs = useRef<Array<HTMLInputElement | null>>([]);

  if (stations.length === 0) {
    return (
      <div className="border-border bg-surface shadow-card mx-auto my-6 max-w-lg rounded-xl border p-6 sm:p-7">
        <div className="flex flex-col items-center text-center">
          <div className="bg-surface-muted text-muted-foreground mb-3 flex h-11 w-11 items-center justify-center rounded-full">
            <MonitorOff className="size-5" aria-hidden />
          </div>
          <h2 className="text-[15px] font-semibold tracking-tight">
            No POS station configured
            {locationLabel ? ` for ${locationLabel}` : ""}
          </h2>
          <p className="text-muted-foreground mt-1.5 max-w-sm text-[12.5px] leading-relaxed">
            POS billing requires an active register station with a 4-digit
            passcode at this branch before opening a shift.
          </p>

          <div className="border-border bg-surface-muted/50 mt-5 grid w-full grid-cols-2 gap-2 rounded-lg border p-3 text-left text-[11.5px]">
            <div>
              <p className="font-medium">1. Add a station</p>
              <p className="text-muted-foreground mt-0.5">
                Create a register &amp; 4-digit PIN in Admin.
              </p>
            </div>
            <div>
              <p className="font-medium">2. Unlock &amp; open shift</p>
              <p className="text-muted-foreground mt-0.5">
                Enter the PIN here to start billing.
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {canManageStations ? (
              <Link href="/admin/stations/new" className={buttonLinkClass}>
                Create POS station
              </Link>
            ) : null}
            <Link href="/pos/sales" className={secondaryLinkClass}>
              View sales history
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const passcode = pin.join("");
  const ready = pin.every(Boolean);

  function fillFrom(index: number, value: string) {
    const digits = value.replace(/\D/g, "");
    if (!digits) return;
    const next = [...pin];
    for (let offset = 0; offset < digits.length; offset += 1) {
      if (index + offset >= PIN_LENGTH) break;
      next[index + offset] = digits[offset] ?? "";
    }
    setPin(next);
    const nextComplete = next.every(Boolean);
    if (nextComplete && !pending) {
      // Let React flush the hidden passcode input value before submitting.
      window.setTimeout(() => formRef.current?.requestSubmit(), 0);
    } else {
      inputs.current[Math.min(index + digits.length, PIN_LENGTH - 1)]?.focus();
    }
  }

  return (
    <div className="bg-background/70 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="station-gate-title"
        className="border-border bg-surface w-full max-w-sm rounded-xl border p-5 shadow-2xl"
      >
        <div className="mb-5 text-center">
          <h2 id="station-gate-title" className="text-[15px] font-semibold">
            Unlock station
          </h2>
          <p className="text-muted-foreground mt-1 text-[12px]">
            Enter the passcode for the station you are working at.
          </p>
        </div>

        <form
          ref={formRef}
          action={action}
          className="space-y-4"
          onSubmit={(event) => {
            if (!ready) event.preventDefault();
          }}
        >
          <input type="hidden" name="redirectTo" value={redirectTo} />
          <input type="hidden" name="passcode" value={passcode} />

          <Field label="Station" htmlFor="pos-station">
            <select
              id="pos-station"
              name="stationId"
              required
              defaultValue={stations[0]?.id}
              className={selectClass}
            >
              {stations.map((station) => (
                <option key={station.id} value={station.id}>
                  {station.name}
                </option>
              ))}
            </select>
          </Field>

          <fieldset>
            <legend className="mb-1.5 text-center text-[12.5px] font-medium">
              Station passcode
            </legend>
            <div className="flex justify-center gap-1.5">
              {pin.map((digit, index) => (
                <input
                  key={index}
                  ref={(element) => {
                    inputs.current[index] = element;
                  }}
                  value={digit}
                  onChange={(event) => fillFrom(index, event.target.value)}
                  onPaste={(event) => {
                    event.preventDefault();
                    fillFrom(index, event.clipboardData.getData("text"));
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Backspace") {
                      event.preventDefault();
                      setPin((current) => {
                        const next = [...current];
                        if (next[index]) {
                          next[index] = "";
                        } else if (index > 0) {
                          next[index - 1] = "";
                        }
                        return next;
                      });
                      if (!pin[index] && index > 0) {
                        inputs.current[index - 1]?.focus();
                      }
                    } else if (event.key === "ArrowLeft" && index > 0) {
                      event.preventDefault();
                      inputs.current[index - 1]?.focus();
                    } else if (
                      event.key === "ArrowRight" &&
                      index < PIN_LENGTH - 1
                    ) {
                      event.preventDefault();
                      inputs.current[index + 1]?.focus();
                    }
                  }}
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={1}
                  autoComplete="off"
                  aria-label={`Passcode digit ${index + 1}`}
                  autoFocus={index === 0}
                  className="border-border bg-surface focus:border-accent/60 focus:ring-accent/15 h-11 w-9 rounded-md border text-center text-[16px] transition-colors outline-none focus:ring-2 sm:w-10"
                />
              ))}
            </div>
            <p className="text-muted-foreground mt-2 text-center text-[11.5px]">
              Enter your 4-digit passcode. Ask an admin if you do not know it.
            </p>
          </fieldset>

          <FormError error={state.error} correlationId={state.correlationId} />
          <button
            type="submit"
            disabled={pending || !ready}
            className={`${primaryButtonClass} w-full`}
          >
            {pending ? "Unlocking…" : "Unlock station"}
          </button>
        </form>
      </div>
    </div>
  );
}

export function LockStationButton({
  locationId,
  redirectTo,
}: {
  locationId: string;
  redirectTo: string;
}) {
  return (
    <form action={lockStationAction}>
      <input type="hidden" name="loc" value={locationId} />
      <input type="hidden" name="next" value={redirectTo} />
      <button type="submit" className={secondaryButtonClass}>
        Lock station
      </button>
    </form>
  );
}
