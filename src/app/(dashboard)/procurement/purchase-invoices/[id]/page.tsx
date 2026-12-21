import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requireCapability } from "@/lib/auth/viewer";
import { getPurchaseInvoice } from "@/modules/procurement/server";
import {
  cancelPurchaseInvoiceAction,
  postPurchaseInvoiceAction,
} from "@/modules/procurement/actions";
import { formatDate, formatMoney } from "@/lib/format";
import {
  backLinkClass,
  buttonClass,
  secondaryLinkClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { StatusBadge } from "@/components/ui/status-badge";
import { PrintButton } from "./print-button";
import { CancelDraftButton } from "./cancel-draft-button";

export default async function PurchaseInvoiceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ postError?: string }>;
}) {
  const viewer = await requireCapability("procurement.read");
  const { id } = await params;
  const { postError } = await searchParams;
  const invoice = await getPurchaseInvoice(id);
  if (!invoice) notFound();

  const landedCharges =
    invoice.freightCost + invoice.dutyCost + invoice.otherCharges;
  const subtotal = invoice.lines.reduce(
    (sum, line) => sum + line.orderedQty * line.unitCost,
    0,
  );
  const total = subtotal + landedCharges;
  const totalOrdered = invoice.lines.reduce(
    (sum, line) => sum + line.orderedQty,
    0,
  );
  const totalAccepted = invoice.lines.reduce(
    (sum, line) => sum + line.acceptedQty,
    0,
  );
  const totalDamaged = invoice.lines.reduce(
    (sum, line) => sum + line.damagedQty,
    0,
  );
  const canReceive = can(viewer, "procurement.receive");
  const canPost = invoice.status === "draft" && canReceive;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <style>{`@page { size: A4 portrait; margin: 12mm; }`}</style>
      <div className="no-print flex items-center justify-between gap-3">
        <Link href="/procurement/purchase-invoices" className={backLinkClass}>
          ← Purchase invoices
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href={`/catalogue/labels?invoiceId=${invoice.id}`}
            className={secondaryLinkClass}
          >
            Print labels
          </Link>
          {canReceive ? (
            <Link
              href="/procurement/purchase-invoices/new"
              className={secondaryLinkClass}
            >
              + New invoice
            </Link>
          ) : null}
          <PrintButton />
        </div>
      </div>

      <PageHeader
        eyebrow="Purchase invoice"
        title={invoice.grnNo}
        meta={
          <>
            <StatusBadge status={invoice.status} />
            <span>{invoice.supplierName}</span>
            <span>{invoice.locationName}</span>
            <span>{formatDate(invoice.receiptDate)}</span>
            {invoice.postedAt ? (
              <span>Posted {formatDate(invoice.postedAt)}</span>
            ) : null}
          </>
        }
        actions={
          canPost ? (
            <div className="flex flex-wrap items-center gap-2">
              <form action={postPurchaseInvoiceAction}>
                <input type="hidden" name="id" value={invoice.id} />
                <button type="submit" className={buttonClass}>
                  Post invoice
                </button>
              </form>
              <form action={cancelPurchaseInvoiceAction}>
                <input type="hidden" name="id" value={invoice.id} />
                <CancelDraftButton />
              </form>
            </div>
          ) : invoice.status === "posted" ? (
            <Link
              href={`/stock?view=batches&loc=${invoice.locationId}`}
              className={secondaryLinkClass}
            >
              View in stock
            </Link>
          ) : null
        }
      />

      <div className="no-print">
        <StatGrid>
          <Stat
            label="Units"
            value={totalOrdered.toLocaleString("en-IN")}
            hint={`${totalAccepted} accepted${totalDamaged > 0 ? ` · ${totalDamaged} damaged` : ""}`}
            tone={totalDamaged > 0 ? "warning" : "default"}
          />
          <Stat
            label="Subtotal"
            value={formatMoney(subtotal)}
            hint={`${invoice.lines.length} line${invoice.lines.length === 1 ? "" : "s"}`}
          />
          <Stat
            label="Landed charges"
            value={formatMoney(landedCharges)}
            hint={
              invoice.landedCostMethod === "by_qty" ? "By quantity" : "By value"
            }
          />
          <Stat label="Grand total" value={formatMoney(total)} />
        </StatGrid>
      </div>

      {postError && invoice.status === "draft" ? (
        <p
          role="alert"
          className="no-print border-warning/30 bg-warning-soft text-warning rounded-md border px-3.5 py-2.5 text-[12.5px]"
        >
          Draft saved, but stock was <strong>not posted</strong>: {postError}
        </p>
      ) : null}

      <article className="bg-surface shadow-card rounded-lg border p-6 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="border-border flex items-start justify-between gap-4 border-b pb-4">
          <div>
            <p className="text-[15px] font-semibold tracking-tight">
              {invoice.supplierName}
            </p>
            <p className="text-muted-foreground mt-0.5 text-[11px] tracking-[0.1em] uppercase">
              Purchase invoice
            </p>
            {invoice.supplierAddress ? (
              <p className="text-muted-foreground mt-1 max-w-md text-[11.5px]">
                {invoice.supplierAddress}
              </p>
            ) : null}
            {invoice.supplierPhone ? (
              <p className="text-muted-foreground text-[11.5px]">
                {invoice.supplierPhone}
              </p>
            ) : null}
            {invoice.supplierGstin ? (
              <p className="text-muted-foreground text-[11.5px]">
                GSTIN {invoice.supplierGstin}
              </p>
            ) : null}
          </div>
          <div className="text-right">
            <p className="font-mono text-[13px] font-semibold">
              {invoice.grnNo}
            </p>
            <p className="text-muted-foreground mt-0.5 text-[11px] capitalize">
              {invoice.status}
            </p>
            <p className="text-muted-foreground mt-0.5 text-[11px]">
              {formatDate(invoice.receiptDate)}
            </p>
          </div>
        </header>

        <dl className="mt-4 grid grid-cols-2 gap-4 text-[12.5px] sm:grid-cols-4">
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Supplier invoice
            </dt>
            <dd className="mt-0.5 font-mono text-[12px]">
              {invoice.supplierInvoiceNo ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Invoice date
            </dt>
            <dd className="mt-0.5">
              {invoice.supplierInvoiceDate
                ? formatDate(invoice.supplierInvoiceDate)
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Received at
            </dt>
            <dd className="mt-0.5">{invoice.locationName}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Posted
            </dt>
            <dd className="mt-0.5">
              {invoice.postedAt ? formatDate(invoice.postedAt) : "Not yet"}
            </dd>
          </div>
        </dl>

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
                  Accepted
                </th>
                <th className="text-muted-foreground bg-surface-muted py-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                  Damaged
                </th>
                <th className="text-muted-foreground bg-surface-muted py-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                  Unit cost
                </th>
                {landedCharges > 0 ? (
                  <th className="text-muted-foreground bg-surface-muted py-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                    Landed/u
                  </th>
                ) : null}
                <th className="text-muted-foreground bg-surface-muted py-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                  Sell price
                </th>
                <th className="text-muted-foreground bg-surface-muted py-2 pr-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((line) => {
                const landedPerUnit =
                  line.acceptedQty > 0
                    ? line.unitCost + line.landedCostShare / line.acceptedQty
                    : line.unitCost;
                return (
                  <tr key={line.id} className="border-border border-b">
                    <td className="py-2 pl-2">
                      <Link
                        href={`/catalogue/${line.variantId}`}
                        className="font-medium hover:underline"
                      >
                        {line.variantName}
                      </Link>
                      <p className="text-muted-foreground font-mono text-[11px]">
                        {line.sku}
                        {line.batchNo ? ` · Batch ${line.batchNo}` : ""}
                        {line.expiryDate
                          ? ` · Exp ${formatDate(line.expiryDate)}`
                          : ""}
                      </p>
                      {line.rejectedQty > 0 ? (
                        <p className="text-muted-foreground text-[11px]">
                          {line.rejectedQty} rejected
                        </p>
                      ) : null}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {line.orderedQty}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {line.acceptedQty}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      <span
                        className={line.damagedQty > 0 ? "text-warning" : ""}
                      >
                        {line.damagedQty}
                      </span>
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {formatMoney(line.unitCost)}
                    </td>
                    {landedCharges > 0 ? (
                      <td className="text-muted-foreground py-2 text-right tabular-nums">
                        {invoice.status === "posted" && line.acceptedQty > 0
                          ? formatMoney(landedPerUnit)
                          : "—"}
                      </td>
                    ) : null}
                    <td className="py-2 text-right tabular-nums">
                      {line.sellingPrice != null ? (
                        formatMoney(line.sellingPrice)
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="py-2 pr-2 text-right font-medium tabular-nums">
                      {formatMoney(line.orderedQty * line.unitCost)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <dl className="mt-4 ml-auto max-w-xs space-y-1 text-[12.5px]">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="tabular-nums">{formatMoney(subtotal)}</dd>
          </div>
          {invoice.freightCost > 0 ? (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Freight</dt>
              <dd className="tabular-nums">
                {formatMoney(invoice.freightCost)}
              </dd>
            </div>
          ) : null}
          {invoice.dutyCost > 0 ? (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Duty</dt>
              <dd className="tabular-nums">{formatMoney(invoice.dutyCost)}</dd>
            </div>
          ) : null}
          {invoice.otherCharges > 0 ? (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Other charges</dt>
              <dd className="tabular-nums">
                {formatMoney(invoice.otherCharges)}
              </dd>
            </div>
          ) : null}
          <div className="border-border flex justify-between border-t pt-1 text-[14px] font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatMoney(total)}</dd>
          </div>
        </dl>

        <dl className="border-border mt-4 grid gap-3 border-t pt-4 text-[12.5px] sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Landed cost
            </dt>
            <dd className="mt-1">
              {formatMoney(landedCharges)} allocated{" "}
              {invoice.landedCostMethod === "by_qty"
                ? "by quantity"
                : "by value"}{" "}
              across accepted units.
            </dd>
          </div>
          {invoice.notes ? (
            <div>
              <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
                Notes
              </dt>
              <dd className="mt-1">{invoice.notes}</dd>
            </div>
          ) : null}
        </dl>
      </article>

      {invoice.status === "draft" && canPost ? (
        <p className="no-print text-muted-foreground text-[12.5px]">
          Draft invoice. Posting adds accepted units as sellable stock, damaged
          units as damaged stock and updates moving-average cost.
        </p>
      ) : null}

      {invoice.status === "posted" ? (
        <Panel className="no-print">
          <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-[12.5px]">
              Invoice posted. Accepted units are now in stock at{" "}
              {invoice.locationName}. Posted invoices cannot be edited; use a
              purchase return for corrections or supplier returns.
            </p>
            {can(viewer, "procurement.return") ? (
              <Link
                href={`/procurement/returns/new?grnId=${invoice.id}`}
                className={secondaryLinkClass}
              >
                Start purchase return
              </Link>
            ) : null}
          </div>
        </Panel>
      ) : null}

      {invoice.status === "cancelled" ? (
        <Panel className="no-print">
          <p className="px-4 py-4 text-[12.5px] sm:px-5">
            This draft invoice was cancelled before posting and moved no stock.
          </p>
        </Panel>
      ) : null}
    </div>
  );
}
