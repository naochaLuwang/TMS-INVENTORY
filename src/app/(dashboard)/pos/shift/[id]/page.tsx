import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCapability } from "@/lib/auth/viewer";
import { getPosSettings, getShiftSummary } from "@/modules/pos/server";
import { listLocations } from "@/modules/locations/server";
import { formatDateTime, formatMoney } from "@/lib/format";
import { backLinkClass } from "@/components/shared/form";
import { PrintButton } from "./print-button";

const labelClass =
  "text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase";

export default async function ShiftReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireCapability("pos.read");
  const { id } = await params;
  const summary = await getShiftSummary(id);
  if (!summary || summary.status !== "closed") notFound();

  const [locations, settings] = await Promise.all([
    listLocations(),
    getPosSettings(summary.locationId),
  ]);
  const location = locations.find((item) => item.id === summary.locationId);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <style>{`@page { size: 80mm auto; margin: 3mm 4mm; }`}</style>
      <div className="no-print flex items-center justify-between gap-3">
        <Link
          href={`/pos/shift?loc=${summary.locationId}`}
          className={backLinkClass}
        >
          ← Shift & drawer
        </Link>
        <PrintButton />
      </div>

      <article className="bg-surface shadow-card rounded-lg border p-6 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <div className="border-border flex items-start justify-between gap-4 border-b pb-4">
          <div>
            <p className="text-[15px] font-semibold tracking-tight">
              {settings?.receiptHeader || location?.name || "TOTAL"}
            </p>
            <p className="text-muted-foreground mt-0.5 text-[11px] tracking-[0.1em] uppercase">
              Shift close receipt
            </p>
            {location?.address ? (
              <p className="text-muted-foreground mt-1 text-[11.5px]">
                {location.address}
              </p>
            ) : null}
            {settings?.phone ? (
              <p className="text-muted-foreground text-[11.5px]">
                {settings.phone}
              </p>
            ) : null}
            {settings?.gstin ? (
              <p className="text-muted-foreground text-[11.5px]">
                GSTIN {settings.gstin}
              </p>
            ) : null}
          </div>
          <div className="text-right">
            <p className="font-mono text-[13px] font-semibold">
              {summary.shiftNo}
            </p>
            <p className="text-muted-foreground mt-0.5 text-[11px] capitalize">
              {summary.status}
            </p>
            <p className="text-muted-foreground mt-0.5 text-[11px]">
              {formatDateTime(summary.closedAt ?? summary.openedAt)}
            </p>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-4 text-[12px] sm:grid-cols-3">
          <div>
            <dt className={labelClass}>Location</dt>
            <dd className="mt-0.5">
              {location ? `${location.code} · ${location.name}` : "—"}
            </dd>
          </div>
          <div>
            <dt className={labelClass}>Opened</dt>
            <dd className="mt-0.5">{formatDateTime(summary.openedAt)}</dd>
          </div>
          <div>
            <dt className={labelClass}>Closed</dt>
            <dd className="mt-0.5">
              {summary.closedAt ? formatDateTime(summary.closedAt) : "—"}
            </dd>
          </div>
        </dl>

        <div className="border-border mt-5 border-y py-4">
          <p className={labelClass}>Total sales</p>
          <p className="mt-1 text-[30px] leading-none font-semibold tracking-tight tabular-nums">
            {formatMoney(summary.salesTotal)}
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 py-4 text-[12.5px] sm:grid-cols-3">
          {[
            { label: "Total cash", value: formatMoney(summary.salesCash) },
            { label: "Total UPI", value: formatMoney(summary.salesUpi) },
            { label: "Total card", value: formatMoney(summary.salesCard) },
            {
              label: "Total MWallet",
              value: formatMoney(summary.salesMwallet),
            },
            { label: "Total MCoins", value: formatMoney(summary.salesMcoins) },
            {
              label: "Total unpaid",
              value: formatMoney(summary.salesDue),
              tone: summary.salesDue > 0 ? "text-warning" : "",
            },
          ].map((item) => (
            <div key={item.label}>
              <dt className={labelClass}>{item.label}</dt>
              <dd
                className={`mt-1 font-semibold tabular-nums ${item.tone ?? ""}`}
              >
                {item.value}
              </dd>
            </div>
          ))}
        </dl>

        <dl className="border-border grid grid-cols-2 gap-x-6 border-t pt-3 text-[12.5px]">
          <div>
            <dt className={labelClass}>Total transactions</dt>
            <dd className="mt-1 font-semibold tabular-nums">
              {summary.salesCount.toLocaleString("en-IN")}
            </dd>
          </div>
          <div>
            <dt className={labelClass}>Total quantity sold</dt>
            <dd className="mt-1 font-semibold tabular-nums">
              {summary.quantitySold.toLocaleString("en-IN")}
            </dd>
          </div>
        </dl>

        {summary.returnsCount > 0 || summary.refundsTotal > 0 ? (
          <div className="border-border mt-4 flex flex-wrap items-end justify-between gap-2 border-t pt-3 text-[12px]">
            <div>
              <p className="font-medium">
                Refunds
                {summary.returnsCount > 0
                  ? ` · ${summary.returnsCount} return${summary.returnsCount === 1 ? "" : "s"}`
                  : ""}
              </p>
              <p className="text-muted-foreground mt-0.5 tabular-nums">
                Cash {formatMoney(summary.refundsCash)} · UPI{" "}
                {formatMoney(summary.refundsUpi)} · Card{" "}
                {formatMoney(summary.refundsCard)} · MWallet{" "}
                {formatMoney(summary.refundsMwallet)}
              </p>
            </div>
            <p className="font-semibold tabular-nums">
              {formatMoney(summary.refundsTotal)}
            </p>
          </div>
        ) : null}

        {summary.salesMwallet > 0 ||
        summary.salesMcoins > 0 ||
        summary.refundsMwallet > 0 ? (
          <div className="border-border mt-4 border-t pt-3 text-[12px]">
            <p className="font-medium">Wallet &amp; loyalty</p>
            <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-4">
              <div>
                <dt className={labelClass}>MWallet redeemed</dt>
                <dd className="mt-0.5 font-semibold tabular-nums">
                  {formatMoney(summary.salesMwallet)}
                </dd>
              </div>
              <div>
                <dt className={labelClass}>MWallet refunded</dt>
                <dd className="mt-0.5 font-semibold tabular-nums">
                  {formatMoney(summary.refundsMwallet)}
                </dd>
              </div>
              <div>
                <dt className={labelClass}>Net MWallet</dt>
                <dd className="mt-0.5 font-semibold tabular-nums">
                  {formatMoney(summary.salesMwallet - summary.refundsMwallet)}
                </dd>
              </div>
              <div>
                <dt className={labelClass}>MCoins redeemed</dt>
                <dd className="mt-0.5 font-semibold tabular-nums">
                  {formatMoney(summary.salesMcoins)}
                </dd>
              </div>
            </dl>
          </div>
        ) : null}

        <div className="border-border mt-5 border-t pt-4">
          <p className="text-[12.5px] font-medium">Cash drawer</p>
          <dl className="mt-2 ml-auto max-w-xs space-y-1.5 text-[12px]">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Opening float</dt>
              <dd className="tabular-nums">
                {formatMoney(summary.openingFloat)}
              </dd>
            </div>
            {summary.refundsCash > 0 ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Cash refunds</dt>
                <dd className="tabular-nums">
                  − {formatMoney(summary.refundsCash)}
                </dd>
              </div>
            ) : null}
            {summary.payInTotal > 0 ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Cash in</dt>
                <dd className="tabular-nums">
                  + {formatMoney(summary.payInTotal)}
                </dd>
              </div>
            ) : null}
            {summary.payOutTotal > 0 ? (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Cash out</dt>
                <dd className="tabular-nums">
                  − {formatMoney(summary.payOutTotal)}
                </dd>
              </div>
            ) : null}
            <div className="border-border flex justify-between gap-4 border-t pt-1.5 font-medium">
              <dt>Expected cash</dt>
              <dd className="tabular-nums">
                {formatMoney(summary.expectedCash)}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Counted cash</dt>
              <dd className="tabular-nums">
                {summary.countedCash === null
                  ? "—"
                  : formatMoney(summary.countedCash)}
              </dd>
            </div>
            <div
              className={`flex justify-between gap-4 font-semibold ${
                summary.cashDifference === null
                  ? ""
                  : summary.cashDifference < 0
                    ? "text-danger"
                    : summary.cashDifference > 0
                      ? "text-warning"
                      : "text-muted-foreground"
              }`}
            >
              <dt>Variance</dt>
              <dd className="tabular-nums">
                {summary.cashDifference === null
                  ? "—"
                  : formatMoney(summary.cashDifference)}
              </dd>
            </div>
          </dl>
          {summary.notes ? (
            <p className="text-muted-foreground border-border mt-4 border-t pt-3 text-[11.5px]">
              Notes: {summary.notes}
            </p>
          ) : null}
        </div>
      </article>
    </div>
  );
}
