"use client";

import { useActionState, useState } from "react";
import {
  createStationAction,
  updateStationAction,
  type FormState,
} from "@/modules/pos/actions";
import type { AdminPosStation, PosLocation } from "@/modules/pos/server";
import {
  buttonClass,
  Field,
  FormError,
  inputClass,
  secondaryButtonSmClass,
  selectClass,
} from "@/components/shared/form";

const initialState: FormState = {};

export function StationForm({
  locations,
  station,
}: {
  locations: PosLocation[];
  station?: AdminPosStation;
}) {
  const isEdit = Boolean(station);
  const [state, action, pending] = useActionState(
    isEdit ? updateStationAction : createStationAction,
    initialState,
  );
  const [showPasscode, setShowPasscode] = useState(false);

  return (
    <form action={action} className="space-y-5">
      {station ? (
        <input type="hidden" name="stationId" value={station.id} />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Location"
          htmlFor="station-location"
          hint={
            station
              ? "Moving this station to another location signs out every session on it."
              : "Stations belong to one branch or warehouse."
          }
        >
          {locations.length > 0 || station ? (
            <select
              id="station-location"
              name="locationId"
              required
              defaultValue={station?.locationId ?? locations[0]?.id}
              className={selectClass}
            >
              {station &&
              !locations.some(
                (location) => location.id === station.locationId,
              ) ? (
                <option value={station.locationId}>
                  {station.locationCode} · {station.locationName} (current)
                </option>
              ) : null}
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.code} · {location.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="text-muted-foreground text-[12.5px]">
              No active branch or warehouse exists yet. Create a location first.
            </p>
          )}
        </Field>

        <Field label="Station name" htmlFor="station-name">
          <input
            id="station-name"
            name="name"
            required
            minLength={1}
            maxLength={80}
            defaultValue={station?.name ?? ""}
            className={inputClass}
            placeholder="Main counter"
          />
        </Field>

        <Field
          label={isEdit ? "New passcode (optional)" : "Passcode"}
          htmlFor="station-passcode"
          hint={
            isEdit
              ? "Leave blank to keep the current passcode. Setting one signs out every session on this station."
              : "4 digits. Share it only with staff working at this station."
          }
        >
          <div className="flex gap-2">
            <input
              id="station-passcode"
              name="passcode"
              type={showPasscode ? "text" : "password"}
              required={!isEdit}
              minLength={4}
              maxLength={4}
              pattern="[0-9]{4}"
              inputMode="numeric"
              autoComplete="off"
              className={inputClass}
            />
            <button
              type="button"
              onClick={() => setShowPasscode((value) => !value)}
              className={secondaryButtonSmClass}
            >
              {showPasscode ? "Hide" : "Show"}
            </button>
          </div>
        </Field>

        {station ? (
          <div className="flex items-center gap-2 pt-6">
            <input
              id="station-active"
              name="isActive"
              type="checkbox"
              value="true"
              defaultChecked={station.isActive}
              className="border-border size-4 rounded"
            />
            <label
              htmlFor="station-active"
              className="text-[12.5px] font-medium"
            >
              Station active
            </label>
          </div>
        ) : null}
      </div>

      <FormError error={state.error} correlationId={state.correlationId} />

      <button
        type="submit"
        disabled={pending || (!station && locations.length === 0)}
        className={buttonClass}
      >
        {pending ? "Saving…" : isEdit ? "Save station" : "Create station"}
      </button>
    </form>
  );
}
