import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requireCapability } from "@/lib/auth/viewer";
import {
  getOpenShift,
  getPosSettings,
  getSale,
  listLocationSalesAssociates,
} from "@/modules/pos/server";
import { getPosStationSession } from "@/modules/pos/station-session";
import { formatDateTime, formatMoney } from "@/lib/format";
import { backLinkClass, secondaryLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { parsePrintFormat } from "@/lib/pos-print";
import { PrintButton } from "./print-button";
import { AdminEditSalePanel } from "./admin-edit-sale";
import { DisplayPaidBroadcaster } from "./display-paid-broadcaster";
import { ReturnSaleForm, VoidSaleForm } from "./sale-actions";

export default async function SaleDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("pos.read");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const sale = await getSale(id);
  if (!sale) notFound();
  const autoPrintRaw = Array.isArray(query.autoprint)
    ? query.autoprint[0]
    : query.autoprint;
  const autoPrintFormat = autoPrintRaw ? parsePrintFormat(autoPrintRaw) : null;
  const justPaid =
    (Array.isArray(query.paid) ? query.paid[0] : query.paid) === "1";

  const isAdmin = can(viewer, "admin.roles");
  const [openShift, settings, associates] = await Promise.all([
    getOpenShift(sale.locationId),
    getPosSettings(sale.locationId),
    isAdmin
      ? listLocationSalesAssociates(sale.locationId)
      : Promise.resolve([]),
  ]);
  const stationSession = await getPosStationSession();
  const station =
    stationSession?.locationId === sale.locationId ? stationSession : null;

  const remainingLines = sale.lines.filter(
    (line) => line.qty - line.returnedQty > 0,
  );
  const canVoid =
    sale.status === "completed" &&
    can(viewer, "pos.void") &&
    openShift !== null &&
    station !== null &&
    sale.returns.length === 0;
  const canReturn =
    sale.status === "completed" &&
    can(viewer, "pos.refund") &&
    openShift !== null &&
    station !== null &&
    sale.dueTotal <= 0 &&
    remainingLines.length > 0;

  const phoneDigits = (sale.customerPhone ?? "").replace(/\D/g, "");
  const waNumber =
    phoneDigits.length === 10
      ? `91${phoneDigits}`
      : phoneDigits.length >= 11
        ? phoneDigits
        : "";
  const storeTitle = settings?.receiptHeader || sale.location.name;
  const waLines = [
    `*${storeTitle}*`,
    `Invoice: ${sale.saleNo}`,
    `Date: ${formatDateTime(sale.createdAt)}`,
    ...sale.lines.map(
      (l) => `• ${l.productName} × ${l.qty} = ${formatMoney(l.lineTotal)}`,
    ),
    `*Total: ${formatMoney(sale.grandTotal)}*`,
    sale.dueTotal > 0
      ? `Balance due: ${formatMoney(sale.dueTotal)}`
      : "Paid in full",
    "Thank you for shopping with us!",
  ];
  const waHref = `https://wa.me/${waNumber}?text=${encodeURIComponent(waLines.join("\n"))}`;

  const exchangeParams = new URLSearchParams({
    loc: sale.locationId,
    exchangeFrom: sale.saleNo,
  });
  if (sale.customerId) exchangeParams.set("customerId", sale.customerId);
  if (sale.customerName) exchangeParams.set("customerName", sale.customerName);
  if (sale.customerPhone)
    exchangeParams.set("customerPhone", sale.customerPhone);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {justPaid && sale.status === "completed" ? (
        <DisplayPaidBroadcaster
          locationId={sale.locationId}
          locationName={sale.location.name}
          customerName={sale.customerName}
          invoiceNo={sale.saleNo}
          grandTotal={sale.grandTotal}
          dueTotal={sale.dueTotal}
        />
      ) : null}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link href="/pos/sales" className={backLinkClass}>
          ← Sales
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/pos" className={secondaryLinkClass}>
            Terminal
          </Link>
          {sale.status === "completed" ? (
            <Link
              href={`/pos?${exchangeParams.toString()}`}
              className={secondaryLinkClass}
            >
              Exchange in POS
            </Link>
          ) : null}
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className={secondaryLinkClass}
          >
            WhatsApp receipt
          </a>
          <PrintButton
            saleId={sale.id}
            sale={sale}
            settings={settings}
            autoPrintFormat={autoPrintFormat}
          />
        </div>
      </div>

      <PageHeader
        eyebrow="POS sale"
        title={sale.saleNo}
        meta={
          <>
            <StatusBadge status={sale.status} />
            <span>
              {sale.location.code} · {sale.location.name}
            </span>
            {station ? <span>Station {station.stationName}</span> : null}
            <span>{formatDateTime(sale.createdAt)}</span>
            {sale.customerName ? <span>{sale.customerName}</span> : null}
            {sale.salesAssociateName ? (
              <span>Associate: {sale.salesAssociateName}</span>
            ) : null}
            {sale.voidedAt ? (
              <span className="text-danger">
                Voided {formatDateTime(sale.voidedAt)}
                {sale.voidReason ? ` · ${sale.voidReason}` : ""}
              </span>
            ) : null}
          </>
        }
      />

      <article className="bg-surface shadow-card rounded-lg border p-6 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="border-border flex items-start justify-between gap-4 border-b pb-4">
          <div>
            <p className="text-[15px] font-semibold tracking-tight">
              {settings?.receiptHeader || sale.location.name}
            </p>
            <p className="text-muted-foreground mt-0.5 text-[11px] tracking-[0.1em] uppercase">
              Tax invoice
            </p>
            {sale.location.address ? (
              <p className="text-muted-foreground mt-1 text-[11.5px]">
                {sale.location.address}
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
            <p className="font-mono text-[13px] font-semibold">{sale.saleNo}</p>
            <p className="text-muted-foreground mt-0.5 text-[11px] capitalize">
              {sale.status}
            </p>
            <p className="text-muted-foreground mt-0.5 text-[11px]">
              {formatDateTime(sale.createdAt)}
            </p>
          </div>
        </header>

        {sale.customerName ||
        sale.customerPhone ||
        sale.customerGstin ||
        sale.salesAssociateName ? (
          <dl className="mt-4 grid grid-cols-2 gap-4 text-[12.5px] sm:grid-cols-4">
            {sale.customerName ? (
              <div>
                <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
                  Customer
                </dt>
                <dd className="mt-0.5">{sale.customerName}</dd>
              </div>
            ) : null}
            {sale.customerPhone ? (
              <div>
                <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
                  Phone
                </dt>
                <dd className="mt-0.5">{sale.customerPhone}</dd>
              </div>
            ) : null}
            {sale.customerGstin ? (
              <div>
                <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
                  GSTIN
                </dt>
                <dd className="mt-0.5">{sale.customerGstin}</dd>
              </div>
            ) : null}
            {sale.salesAssociateName ? (
              <div>
                <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
                  Sales associate
                </dt>
                <dd className="mt-0.5">{sale.salesAssociateName}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        <div className="mt-5 overflow-x-auto">
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="border-border border-y">
                <th className="text-muted-foreground bg-surface-muted py-2 pl-2 text-left text-[10px] font-medium tracking-[0.08em] uppercase">
                  Item
                </th>
                <th className="text-muted-foreground bg-surface-muted py-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                  Qty
                </th>
                <th className="text-muted-foreground bg-surface-muted py-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                  Price
                </th>
                <th className="text-muted-foreground bg-surface-muted py-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                  Discount
                </th>
                <th className="text-muted-foreground bg-surface-muted py-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                  GST
                </th>
                <th className="text-muted-foreground bg-surface-muted py-2 pr-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {sale.lines.map((line) => (
                <tr key={line.id} className="border-border border-b">
                  <td className="py-2 pl-2">
                    <p className="font-medium">{line.productName}</p>
                    <p className="text-muted-foreground font-mono text-[11px]">
                      {line.sku}
                      {line.variantName !== line.productName
                        ? ` · ${line.variantName}`
                        : ""}
                      {line.gstRate > 0 ? ` · ${line.gstRate}%` : ""}
                    </p>
                    {line.returnedQty > 0 ? (
                      <p className="text-warning text-[11px]">
                        {line.returnedQty} returned
                      </p>
                    ) : null}
                  </td>
                  <td className="py-2 text-right tabular-nums">{line.qty}</td>
                  <td className="py-2 text-right tabular-nums">
                    {formatMoney(line.unitPrice)}
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {line.discountAmount > 0
                      ? formatMoney(line.discountAmount)
                      : "—"}
                  </td>
                  <td className="py-2 text-right tabular-nums">
                    {formatMoney(line.gstAmount)}
                  </td>
                  <td className="py-2 pr-2 text-right font-medium tabular-nums">
                    {formatMoney(line.lineTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="mt-4 ml-auto max-w-xs space-y-1 text-[12.5px]">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Taxable value</dt>
            <dd className="tabular-nums">{formatMoney(sale.taxableTotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">GST (inclusive)</dt>
            <dd className="tabular-nums">{formatMoney(sale.gstTotal)}</dd>
          </div>
          {sale.discountTotal > 0 ? (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">
                Discount
                {sale.billDiscountAmount > 0
                  ? ` (incl. bill ${sale.billDiscountType === "percent" ? `${sale.billDiscountValue}%` : formatMoney(sale.billDiscountAmount)})`
                  : ""}
              </dt>
              <dd className="tabular-nums">
                {formatMoney(sale.discountTotal)}
              </dd>
            </div>
          ) : null}
          {sale.extraChargeAmount > 0 ? (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">
                {sale.extraChargeLabel || "Extra charge"} (non-GST)
              </dt>
              <dd className="tabular-nums">
                +{formatMoney(sale.extraChargeAmount)}
              </dd>
            </div>
          ) : null}
          <div className="border-border flex justify-between border-t pt-1 text-[14px] font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatMoney(sale.grandTotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Paid</dt>
            <dd className="tabular-nums">{formatMoney(sale.paidTotal)}</dd>
          </div>
          {sale.dueTotal > 0 ? (
            <div className="text-warning flex justify-between font-medium">
              <dt>Due</dt>
              <dd className="tabular-nums">{formatMoney(sale.dueTotal)}</dd>
            </div>
          ) : null}
        </dl>

        <dl className="border-border mt-4 grid gap-3 border-t pt-4 text-[12.5px] sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Payment
            </dt>
            <dd className="mt-1 space-y-0.5">
              {sale.tenders.map((tender) => (
                <p key={tender.id} className="tabular-nums">
                  {tender.method.toUpperCase()} · {formatMoney(tender.amount)}
                  {tender.reference ? (
                    <span className="text-muted-foreground">
                      {" "}
                      · {tender.reference}
                    </span>
                  ) : null}
                </p>
              ))}
              {sale.customerExternalId &&
              sale.status === "completed" &&
              Math.floor(
                sale.tenders
                  .filter(
                    (t) =>
                      t.method !== "mwallet" &&
                      t.method !== "mcoins" &&
                      t.method !== "gift_card",
                  )
                  .reduce((sum, t) => sum + t.amount, 0) / 100,
              ) > 0 ? (
                <p className="text-success font-medium tabular-nums">
                  +
                  {Math.floor(
                    sale.tenders
                      .filter(
                        (t) =>
                          t.method !== "mwallet" &&
                          t.method !== "mcoins" &&
                          t.method !== "gift_card",
                      )
                      .reduce((sum, t) => sum + t.amount, 0) / 100,
                  )}{" "}
                  mCoins earned
                </p>
              ) : null}
            </dd>
          </div>
          {sale.notes ? (
            <div>
              <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
                Notes
              </dt>
              <dd className="mt-1">{sale.notes}</dd>
            </div>
          ) : null}
        </dl>

        {settings?.footerNote ? (
          <p className="text-muted-foreground border-border mt-5 border-t pt-4 text-center text-[11.5px]">
            {settings.footerNote}
          </p>
        ) : null}
      </article>

      {sale.returns.length > 0 ? (
        <Panel className="no-print">
          <PanelHeader
            title="Returns"
            description={`Refunded ${formatMoney(sale.returnedTotal)} across ${sale.returns.length} return${sale.returns.length === 1 ? "" : "s"}.`}
          />
          <ul className="divide-border divide-y">
            {sale.returns.map((saleReturn) => (
              <li key={saleReturn.id} className="space-y-2 px-4 py-3 sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-[12.5px] font-medium">
                      {saleReturn.returnNo}
                    </p>
                    <p className="text-muted-foreground text-[11.5px]">
                      {formatDateTime(saleReturn.createdAt)} ·{" "}
                      {saleReturn.reason}
                    </p>
                  </div>
                  <p className="text-[12.5px] font-semibold tabular-nums">
                    {formatMoney(saleReturn.refundTotal)}
                  </p>
                </div>
                <ul className="text-muted-foreground space-y-0.5 text-[11.5px]">
                  {saleReturn.lines.map((line) => {
                    const sold = sale.lines.find(
                      (item) => item.id === line.saleLineId,
                    );
                    return (
                      <li key={line.id}>
                        {line.qty} × {sold?.productName ?? "item"} ·{" "}
                        {formatMoney(line.refundAmount)}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      {isAdmin ? (
        <AdminEditSalePanel sale={sale} associates={associates} />
      ) : null}

      {canVoid ? (
        <div className="no-print">
          <VoidSaleForm saleId={sale.id} />
        </div>
      ) : null}

      {canReturn ? (
        <div className="no-print">
          <ReturnSaleForm
            saleId={sale.id}
            canRefundToWallet={Boolean(sale.customerExternalId)}
            lines={remainingLines.map((line) => ({
              id: line.id,
              sku: line.sku,
              productName: line.productName,
              variantName: line.variantName,
              qty: line.qty,
              lineTotal: line.lineTotal,
              returnedQty: line.returnedQty,
              refundedAmount: line.refundedAmount,
            }))}
          />
        </div>
      ) : null}

      {sale.status === "completed" && (!openShift || !station) ? (
        <p className="no-print text-muted-foreground text-[12.5px]">
          {!station
            ? "Unlock a POS station at this location to void or take a return."
            : "Open a shift at this location to void or take a return."}
        </p>
      ) : null}
    </div>
  );
}
