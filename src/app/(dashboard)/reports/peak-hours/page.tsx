import Link from "next/link";
import { canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import { getPeakHoursReport } from "@/modules/reporting/server";
import { resolveReportWindow } from "@/lib/date-range";
import { formatMoney } from "@/lib/format";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { EmptyState } from "@/components/ui/empty-state";
import { ReportFilterBar } from "../report-filter-bar";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const HOURS = Array.from({ length: 15 }, (_, i) => i + 8); // 8 AM .. 10 PM

function formatHourShort(h: number) {
  const suffix = h >= 12 ? "p" : "a";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${suffix}`;
}

export default async function PeakHoursPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("inventory.read");
  if (!canAny(viewer, ["pos.read", "pos.sell"])) {
    return (
      <EmptyState
        title="Access required"
        description="Requires POS read or sell permissions."
      />
    );
  }

  const sp = await searchParams;
  const window = resolveReportWindow({
    range: firstParam(sp.range) ?? "30d",
    from: firstParam(sp.from),
    to: firstParam(sp.to),
  });
  const locations = await listLocations();
  const branchOptions = locations.filter((l) => !l.is_system);
  const fixedLocationId =
    branchOptions.length === 1 ? branchOptions[0].id : undefined;
  const locationId = fixedLocationId ?? (firstParam(sp.loc) || undefined);

  const report = await getPeakHoursReport({
    fromIso: window.fromIso,
    toIso: window.toIso,
    locationId,
  });

  const cellMap = new Map(
    report.cells.map((c) => [`${c.dayIndex}:${c.hour}`, c]),
  );
  const maxRevenue = Math.max(1, ...report.cells.map((c) => c.revenue));

  return (
    <div className="space-y-5">
      <div>
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Traffic & staffing"
            title="Peak-hour sales heatmap"
            subtitle={`Busiest hours and days of the week (IST) · ${window.label}`}
          />
        </div>
      </div>

      <ReportFilterBar
        action="/reports/peak-hours"
        idPrefix="peak"
        rangeKey={window.mode === "custom" ? "custom" : window.rangeKey}
        startDay={window.startDay}
        endDay={window.endDay}
        locations={fixedLocationId ? [] : branchOptions}
        locationId={locationId}
      />

      <StatGrid>
        <Stat label="Busiest hour" value={report.peakHourLabel} />
        <Stat label="Busiest day" value={report.peakDayLabel} />
        <Stat
          label="Total bills"
          value={report.totalBills.toLocaleString("en-IN")}
        />
        <Stat label="Total revenue" value={formatMoney(report.totalRevenue)} />
      </StatGrid>

      <Panel>
        <PanelHeader
          title="Hourly revenue matrix (8 AM – 10 PM IST)"
          description="Darker cells indicate higher revenue; hover a cell for exact bill count and sales."
        />
        <div className="border-border overflow-x-auto border-t p-4 sm:p-5">
          <table className="w-full min-w-[680px] border-separate border-spacing-1 text-[11px]">
            <thead>
              <tr>
                <th className="text-muted-foreground w-12 text-left font-medium">
                  Day
                </th>
                {HOURS.map((h) => (
                  <th
                    key={h}
                    className="text-muted-foreground text-center font-medium"
                  >
                    {formatHourShort(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DAYS.map((day, dIdx) => (
                <tr key={day}>
                  <td className="font-medium">{day}</td>
                  {HOURS.map((h) => {
                    const cell = cellMap.get(`${dIdx}:${h}`);
                    const intensity = cell ? cell.revenue / maxRevenue : 0;
                    const bg =
                      intensity === 0
                        ? "bg-muted/30 text-muted-foreground/50"
                        : intensity < 0.25
                          ? "bg-accent/15 text-foreground"
                          : intensity < 0.5
                            ? "bg-accent/35 text-foreground"
                            : intensity < 0.75
                              ? "bg-accent/65 text-accent-foreground"
                              : "bg-accent text-accent-foreground font-semibold";
                    return (
                      <td
                        key={h}
                        title={
                          cell
                            ? `${day} ${formatHourShort(h)}: ${cell.bills} bill(s), ${formatMoney(cell.revenue)}`
                            : `${day} ${formatHourShort(h)}: No sales`
                        }
                        className={`h-9 rounded text-center tabular-nums ${bg}`}
                      >
                        {cell ? cell.bills : "·"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
