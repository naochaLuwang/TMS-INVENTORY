"use client";

import { useState, type ReactNode } from "react";
import {
  REPORT_RANGE_OPTIONS,
  resolveReportWindow,
  type ReportRangeKey,
} from "@/lib/date-range";
import { inputClass, selectClass } from "@/components/shared/form";
import { ResponsiveFilterForm } from "@/components/shared/filter-form";

export function ReportFilterBar({
  action,
  idPrefix,
  rangeKey,
  startDay,
  endDay,
  reversed = false,
  locations,
  locationId,
  extra,
}: {
  action: string;
  idPrefix: string;
  rangeKey: ReportRangeKey | "custom";
  startDay: string;
  endDay: string;
  reversed?: boolean;
  locations: { id: string; code: string; name: string }[];
  locationId?: string;
  extra?: ReactNode;
}) {
  const [selectedRange, setSelectedRange] = useState<ReportRangeKey | "custom">(
    rangeKey,
  );
  const [from, setFrom] = useState(startDay);
  const [to, setTo] = useState(endDay);
  const summary = resolveReportWindow(
    selectedRange === "custom"
      ? { range: "custom", from, to }
      : { range: selectedRange },
  );
  const location = locations.find((item) => item.id === locationId);

  return (
    <div className="border-border border-b">
      <ResponsiveFilterForm
        action={action}
        variant="bar"
        sheetTitle="Report filters"
        mobileSummary={
          location
            ? `${summary.label} · ${location.code}`
            : `${summary.label} · all locations`
        }
      >
        <div className="w-full space-y-1 sm:w-36">
          <label
            htmlFor={`${idPrefix}-range`}
            className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase"
          >
            Range
          </label>
          <select
            id={`${idPrefix}-range`}
            name="range"
            value={selectedRange}
            onChange={(event) => {
              const next = event.target.value as ReportRangeKey | "custom";
              setSelectedRange(next);
              if (next !== "custom") {
                const resolved = resolveReportWindow({ range: next });
                setFrom(resolved.startDay);
                setTo(resolved.endDay);
              }
            }}
            className={selectClass}
          >
            {REPORT_RANGE_OPTIONS.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
            <option value="custom">Custom</option>
          </select>
        </div>

        <div className="w-full space-y-1 sm:w-36">
          <label
            htmlFor={`${idPrefix}-from`}
            className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase"
          >
            From
          </label>
          <input
            id={`${idPrefix}-from`}
            name={selectedRange === "custom" ? "from" : undefined}
            type="date"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              setSelectedRange("custom");
            }}
            className={inputClass}
          />
        </div>

        <div className="w-full space-y-1 sm:w-36">
          <label
            htmlFor={`${idPrefix}-to`}
            className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase"
          >
            To
          </label>
          <input
            id={`${idPrefix}-to`}
            name={selectedRange === "custom" ? "to" : undefined}
            type="date"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setSelectedRange("custom");
            }}
            className={inputClass}
          />
        </div>

        {locations.length > 1 ? (
          <div className="w-full space-y-1 sm:w-auto sm:min-w-44">
            <label
              htmlFor={`${idPrefix}-loc`}
              className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase"
            >
              Location
            </label>
            <select
              id={`${idPrefix}-loc`}
              name="loc"
              defaultValue={locationId ?? ""}
              className={selectClass}
            >
              <option value="">All locations</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.code} · {location.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {extra}
      </ResponsiveFilterForm>

      {reversed ? (
        <p
          role="alert"
          className="text-warning border-border border-t px-4 py-1.5 text-[11.5px] sm:px-5"
        >
          From date was after To date; the range was applied in reverse.
        </p>
      ) : null}
    </div>
  );
}
