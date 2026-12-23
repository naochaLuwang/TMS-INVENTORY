"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, SlidersHorizontal, X } from "lucide-react";
import {
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  selectClass,
} from "@/components/shared/form";
import type { ReportWindow } from "@/lib/date-range";
import type { DashboardTab } from "./dashboard-shared";

type LocationOption = { id: string; code: string; name: string };
type TabLink = { label: string; href: string; active: boolean };

export function MobileDashboardBar({
  title,
  tab,
  tabs,
  reportWindow,
  locationLabel,
  locationOptions,
  selectedLocationId,
  presetLinks,
  resetHref,
  showReset,
}: {
  title: string;
  tab: DashboardTab;
  tabs: TabLink[];
  reportWindow: ReportWindow;
  locationLabel: string;
  locationOptions: LocationOption[];
  selectedLocationId: string | null;
  presetLinks: TabLink[];
  resetHref: string;
  showReset: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState(
    selectedLocationId ?? "",
  );

  function openFilters() {
    setSelectedLocation(selectedLocationId ?? "");
    setOpen(true);
  }

  function closeFilters() {
    setLocationPickerOpen(false);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (locationPickerOpen) setLocationPickerOpen(false);
      else setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [locationPickerOpen, open]);

  const selectedLocationOption = locationOptions.find(
    (loc) => loc.id === selectedLocation,
  );
  const selectedLocationText = selectedLocationOption
    ? `${selectedLocationOption.code} · ${selectedLocationOption.name}`
    : "All locations";

  return (
    <>
      <div className="space-y-3 lg:hidden">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[24px] leading-tight font-semibold tracking-tight">
              {title}
            </h1>
            <p className="text-muted-foreground mt-0.5 truncate text-[12px]">
              {locationLabel} · {reportWindow.label}
            </p>
          </div>
          <button
            type="button"
            onClick={openFilters}
            aria-label="Open dashboard filters"
            aria-expanded={open}
            className="border-border bg-surface text-muted-foreground hover:text-foreground grid size-11 shrink-0 place-items-center rounded-full border transition-colors"
          >
            <SlidersHorizontal className="size-[18px]" aria-hidden />
          </button>
        </div>

        <nav
          aria-label="Dashboard view"
          className="bg-surface-muted border-border flex gap-0.5 rounded-xl border p-1"
        >
          {tabs.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              className={`flex h-10 flex-1 items-center justify-center rounded-lg text-[12px] font-medium whitespace-nowrap transition-colors ${
                item.active
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-muted-foreground"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {reportWindow.reversed ? (
          <p className="border-warning/30 bg-warning/10 text-warning rounded-lg border px-3 py-2 text-[12px]">
            Dates reordered chronologically.
          </p>
        ) : null}
      </div>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-hidden={locationPickerOpen || undefined}
          aria-labelledby="mobile-dashboard-filters-title"
          className="bg-foreground/30 fixed inset-0 z-50 flex items-end lg:hidden"
        >
          <button
            type="button"
            aria-label="Close filters"
            onClick={closeFilters}
            className="absolute inset-0"
          />
          <div className="bg-surface relative max-h-[88dvh] w-full overflow-y-auto rounded-t-2xl border-t shadow-xl">
            <div className="border-border bg-surface sticky top-0 z-10 flex items-center justify-between border-b px-4 py-3">
              <h2
                id="mobile-dashboard-filters-title"
                className="text-[15px] font-semibold"
              >
                Filters
              </h2>
              <button
                type="button"
                autoFocus
                onClick={closeFilters}
                aria-label="Close filters"
                className="text-muted-foreground hover:text-foreground grid size-9 place-items-center rounded-full transition-colors"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            <div className="space-y-5 px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
              <section>
                <p className="text-[12px] font-semibold">Period</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {presetLinks.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={closeFilters}
                      aria-current={item.active ? "page" : undefined}
                      className={`flex h-11 items-center justify-center rounded-lg border text-[13px] font-medium transition-colors ${
                        item.active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-surface text-muted-foreground"
                      }`}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </section>

              <form action="/dashboard" method="get" className="space-y-3">
                <input type="hidden" name="tab" value={tab} />
                <input type="hidden" name="range" value="custom" />
                {locationOptions.length > 1 ? (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="mobile-dash-loc"
                      className="text-[12.5px] font-medium"
                    >
                      Location
                    </label>
                    <input type="hidden" name="loc" value={selectedLocation} />
                    <button
                      id="mobile-dash-loc"
                      type="button"
                      aria-haspopup="dialog"
                      aria-expanded={locationPickerOpen}
                      onClick={() => setLocationPickerOpen(true)}
                      className={`${selectClass} flex min-h-11 items-center justify-between gap-2 text-left`}
                    >
                      <span className="truncate">{selectedLocationText}</span>
                      <ChevronDown
                        className="text-muted-foreground size-4 shrink-0"
                        aria-hidden
                      />
                    </button>
                  </div>
                ) : null}
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="mobile-dash-from"
                      className="text-[12.5px] font-medium"
                    >
                      From
                    </label>
                    <input
                      id="mobile-dash-from"
                      name="from"
                      type="date"
                      defaultValue={reportWindow.startDay}
                      className={`${inputClass} min-h-11`}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="mobile-dash-to"
                      className="text-[12.5px] font-medium"
                    >
                      To
                    </label>
                    <input
                      id="mobile-dash-to"
                      name="to"
                      type="date"
                      defaultValue={reportWindow.endDay}
                      className={`${inputClass} min-h-11`}
                    />
                  </div>
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="submit"
                    className={`${primaryButtonClass} min-h-11 flex-1`}
                  >
                    Apply
                  </button>
                  {showReset ? (
                    <Link
                      href={resetHref}
                      onClick={closeFilters}
                      className={`${secondaryButtonClass} min-h-11`}
                    >
                      Reset
                    </Link>
                  ) : null}
                </div>
              </form>
            </div>
          </div>
        </div>
      ) : null}

      {open && locationPickerOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-dashboard-location-title"
          className="bg-foreground/30 fixed inset-0 z-[60] flex items-end lg:hidden"
        >
          <button
            type="button"
            aria-label="Close location picker"
            onClick={() => setLocationPickerOpen(false)}
            className="absolute inset-0"
          />
          <div className="bg-surface relative max-h-[70dvh] w-full overflow-y-auto rounded-t-2xl border-t shadow-xl">
            <div className="border-border bg-surface sticky top-0 z-10 flex items-center justify-between border-b px-4 py-3">
              <h3
                id="mobile-dashboard-location-title"
                className="text-[15px] font-semibold"
              >
                Location
              </h3>
              <button
                type="button"
                autoFocus
                onClick={() => setLocationPickerOpen(false)}
                aria-label="Close location picker"
                className="text-muted-foreground hover:text-foreground grid size-9 place-items-center rounded-full transition-colors"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <ul
              role="listbox"
              aria-label="Location"
              className="divide-border divide-y pb-[calc(env(safe-area-inset-bottom)+0.25rem)]"
            >
              <li>
                <button
                  type="button"
                  role="option"
                  aria-selected={selectedLocation === ""}
                  onClick={() => {
                    setSelectedLocation("");
                    setLocationPickerOpen(false);
                  }}
                  className="hover:bg-surface-muted/60 flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left text-[13px] transition-colors"
                >
                  <span>All locations</span>
                  {selectedLocation === "" ? (
                    <Check
                      className="text-accent size-4 shrink-0"
                      aria-hidden
                    />
                  ) : null}
                </button>
              </li>
              {locationOptions.map((loc) => (
                <li key={loc.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selectedLocation === loc.id}
                    onClick={() => {
                      setSelectedLocation(loc.id);
                      setLocationPickerOpen(false);
                    }}
                    className="hover:bg-surface-muted/60 flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left text-[13px] transition-colors"
                  >
                    <span className="min-w-0 truncate">
                      <span className="font-medium">{loc.code}</span> ·{" "}
                      {loc.name}
                    </span>
                    {selectedLocation === loc.id ? (
                      <Check
                        className="text-accent size-4 shrink-0"
                        aria-hidden
                      />
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </>
  );
}
