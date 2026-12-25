import type { PosSettings, SaleDetail } from "@/modules/pos/server";
import { amountInWordsINR } from "@/lib/amount-in-words";
import { formatDateTime, formatMoney } from "@/lib/format";
import type { PrintFormat } from "@/lib/pos-print";

function pageCss(format: PrintFormat): string {
  switch (format) {
    case "58mm":
      return `@page { size: 58mm auto; margin: 2mm 3mm; }`;
    case "80mm":
      return `@page { size: 80mm auto; margin: 3mm 4mm; }`;
    case "a5":
      return `@page { size: A5 portrait; margin: 8mm; }`;
    case "a4":
      return `@page { size: A4 portrait; margin: 12mm; }`;
  }
}

export function ReceiptPrintView({
  sale,
  settings,
  format,
  upiQrDataUrl,
}: {
  sale: SaleDetail;
  settings: PosSettings | null;
  format: PrintFormat;
  upiQrDataUrl?: string | null;
}) {
  const storeTitle = settings?.receiptHeader || sale.location.name;

  return (
    <div className="bg-white text-black">
      <style>{`
        ${pageCss(format)}
        @media print {
          html, body {
            background: #fff !important;
            color: #000 !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      {format === "58mm" || format === "80mm" ? (
        <ThermalReceipt
          sale={sale}
          settings={settings}
          storeTitle={storeTitle}
          narrow={format === "58mm"}
        />
      ) : (
        <BillBookInvoice
          sale={sale}
          settings={settings}
          storeTitle={storeTitle}
          a4={format === "a4"}
          upiQrDataUrl={upiQrDataUrl}
        />
      )}
    </div>
  );
}

function ThermalReceipt({
  sale,
  settings,
  storeTitle,
  narrow,
}: {
  sale: SaleDetail;
  settings: PosSettings | null;
  storeTitle: string;
  narrow: boolean;
}) {
  const widthClass = narrow ? "w-[48mm] text-[10px]" : "w-[72mm] text-[11px]";

  return (
    <article
      className={`${widthClass} mx-auto bg-white py-2 leading-snug text-black`}
    >
      <header className="border-b border-dashed border-black/40 pb-2 text-center">
        <p
          className={narrow ? "text-[12px] font-bold" : "text-[14px] font-bold"}
        >
          {storeTitle}
        </p>
        {sale.location.address ? (
          <p className="mt-0.5 text-[9.5px] text-black/80">
            {sale.location.address}
          </p>
        ) : null}
        {settings?.phone ? (
          <p className="text-[9.5px] text-black/80">Ph: {settings.phone}</p>
        ) : null}
        {settings?.gstin ? (
          <p className="text-[9.5px] text-black/80">GSTIN: {settings.gstin}</p>
        ) : null}
        <p className="mt-1 text-[9.5px] font-semibold tracking-wider uppercase">
          Tax Invoice
        </p>
      </header>

      <div className="space-y-0.5 border-b border-dashed border-black/40 py-1.5 text-[9.5px]">
        <div className="flex justify-between gap-2">
          <span>Bill:</span>
          <span className="font-mono font-semibold">{sale.saleNo}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Date:</span>
          <span>{formatDateTime(sale.createdAt)}</span>
        </div>
        {sale.customerName ? (
          <div className="flex justify-between gap-2">
            <span>Customer:</span>
            <span className="truncate text-right">
              {sale.customerName}
              {sale.customerPhone ? ` (${sale.customerPhone})` : ""}
            </span>
          </div>
        ) : null}
        {sale.salesAssociateName ? (
          <div className="flex justify-between gap-2">
            <span>Staff:</span>
            <span className="truncate text-right">
              {sale.salesAssociateName}
            </span>
          </div>
        ) : null}
      </div>

      {narrow ? (
        <div className="divide-y divide-dashed divide-black/25 border-b border-dashed border-black/40 py-1">
          {sale.lines.map((line) => (
            <div key={line.id} className="py-1">
              <p className="font-medium">
                {line.productName}
                {line.variantName !== line.productName
                  ? ` · ${line.variantName}`
                  : ""}
              </p>
              <div className="flex justify-between font-mono text-[9.5px] tabular-nums">
                <span>
                  {line.qty} x {formatMoney(line.unitPrice)}
                  {line.discountAmount > 0
                    ? ` (-${formatMoney(line.discountAmount)})`
                    : ""}
                </span>
                <span className="font-semibold">
                  {formatMoney(line.lineTotal)}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <table className="w-full border-collapse border-b border-dashed border-black/40 text-[10.5px]">
          <thead>
            <tr className="border-b border-dashed border-black/40 text-[9.5px] uppercase">
              <th className="py-1 text-left font-semibold">Item</th>
              <th className="py-1 text-right font-semibold">Qty</th>
              <th className="py-1 text-right font-semibold">Rate</th>
              <th className="py-1 text-right font-semibold">Amt</th>
            </tr>
          </thead>
          <tbody>
            {sale.lines.map((line) => (
              <tr
                key={line.id}
                className="border-b border-dashed border-black/15 last:border-b-0"
              >
                <td className="py-1 pr-1 align-top">
                  <p className="font-medium">{line.productName}</p>
                  <p className="text-[9px] text-black/75">
                    {line.sku}
                    {line.discountAmount > 0
                      ? ` · Disc ${formatMoney(line.discountAmount)}`
                      : ""}
                    {line.gstRate > 0 ? ` · GST ${line.gstRate}%` : ""}
                  </p>
                </td>
                <td className="py-1 text-right align-top tabular-nums">
                  {line.qty}
                </td>
                <td className="py-1 text-right align-top tabular-nums">
                  {formatMoney(line.unitPrice)}
                </td>
                <td className="py-1 text-right align-top font-medium tabular-nums">
                  {formatMoney(line.lineTotal)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="space-y-0.5 border-b border-dashed border-black/40 py-1.5 text-[10px] tabular-nums">
        <div className="flex justify-between">
          <span>Taxable</span>
          <span>{formatMoney(sale.taxableTotal)}</span>
        </div>
        <div className="flex justify-between">
          <span>GST (incl.)</span>
          <span>{formatMoney(sale.gstTotal)}</span>
        </div>
        {sale.discountTotal > 0 ? (
          <div className="flex justify-between">
            <span>Discount</span>
            <span>-{formatMoney(sale.discountTotal)}</span>
          </div>
        ) : null}
        {sale.extraChargeAmount > 0 ? (
          <div className="flex justify-between">
            <span>{sale.extraChargeLabel || "Extra charge"}</span>
            <span>+{formatMoney(sale.extraChargeAmount)}</span>
          </div>
        ) : null}
        <div className="mt-1 flex justify-between border-t border-dashed border-black/40 pt-1 text-[13px] font-bold">
          <span>TOTAL</span>
          <span>{formatMoney(sale.grandTotal)}</span>
        </div>
        <div className="flex justify-between">
          <span>Paid</span>
          <span>{formatMoney(sale.paidTotal)}</span>
        </div>
        {sale.dueTotal > 0 ? (
          <div className="flex justify-between font-semibold">
            <span>Balance Due</span>
            <span>{formatMoney(sale.dueTotal)}</span>
          </div>
        ) : null}
      </div>

      {sale.tenders.length > 0 ? (
        <div className="border-b border-dashed border-black/40 py-1.5 text-[9.5px]">
          {sale.tenders.map((tender) => (
            <div key={tender.id} className="flex justify-between tabular-nums">
              <span>
                {tender.method.toUpperCase()}
                {tender.reference ? ` (${tender.reference})` : ""}
              </span>
              <span>{formatMoney(tender.amount)}</span>
            </div>
          ))}
        </div>
      ) : null}

      <footer className="pt-2 text-center text-[9.5px] text-black/80">
        {settings?.footerNote ? (
          <p>{settings.footerNote}</p>
        ) : (
          <p>Thank you for shopping with us!</p>
        )}
      </footer>
    </article>
  );
}

function BillBookInvoice({
  sale,
  settings,
  storeTitle,
  a4,
  upiQrDataUrl,
}: {
  sale: SaleDetail;
  settings: PosSettings | null;
  storeTitle: string;
  a4: boolean;
  upiQrDataUrl?: string | null;
}) {
  const theme = settings?.invoiceTheme ?? "classic";
  const accent = settings?.invoiceAccent ?? "#0f172a";
  const invoiceTitle = settings?.invoiceTitle?.trim() || "Tax Invoice";
  const showLogo = settings?.showLogo ?? true;
  const showMrpSavings = settings?.showMrpSavings ?? true;
  const showGstSplit = settings?.showGstSplit ?? true;
  const showAssociate = settings?.showAssociate ?? true;
  const showAmountWords = settings?.showAmountWords ?? true;
  const showUpiQr = settings?.showUpiQr ?? true;
  const signatureLabel =
    settings?.signatureLabel?.trim() || "Authorised Signatory";

  const containerClass = a4
    ? "mx-auto max-w-[190mm] text-[12px]"
    : "mx-auto max-w-[136mm] text-[10.5px]";

  const isModern = theme === "modern";
  const isLuxury = theme === "luxury";
  const isCompact = theme === "compact";

  const outerBorder = isModern
    ? "rounded-lg border border-black/20 overflow-hidden"
    : isLuxury
      ? "border-2 border-black/75"
      : "border border-black/60";

  const totalSavings = sale.lines.reduce((sum, l) => {
    const mrpDiff =
      l.mrp != null && l.mrp > l.unitPrice ? (l.mrp - l.unitPrice) * l.qty : 0;
    return sum + mrpDiff + l.discountAmount;
  }, 0);

  return (
    <article
      className={`${containerClass} ${outerBorder} bg-white leading-snug text-black`}
    >
      <div
        className="flex items-center justify-between border-b border-black/30 px-3 py-1.5"
        style={
          isModern
            ? { backgroundColor: accent, color: "#ffffff" }
            : isLuxury
              ? { borderBottomColor: accent, backgroundColor: "#faf8f5" }
              : { backgroundColor: "rgba(0,0,0,0.04)" }
        }
      >
        <span
          className={`text-[11px] font-bold tracking-[0.1em] uppercase ${
            isLuxury ? "font-serif tracking-[0.16em]" : ""
          }`}
        >
          {invoiceTitle}
        </span>
        <span className="text-[10px] opacity-80">Original for Recipient</span>
      </div>

      <header className="grid grid-cols-2 border-b border-black/40">
        <div className="flex items-start gap-2.5 border-r border-black/40 p-2.5">
          {showLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src="/logo-mark.png"
              alt={storeTitle}
              className="mt-0.5 size-9 shrink-0 rounded object-contain"
            />
          ) : null}
          <div className="min-w-0">
            <p
              className={`${
                a4 ? "text-[15px]" : "text-[13px]"
              } font-bold ${isLuxury ? "font-serif" : ""}`}
              style={isLuxury || isModern ? { color: accent } : undefined}
            >
              {storeTitle}
            </p>
            {sale.location.address ? (
              <p className="mt-0.5 text-black/80">{sale.location.address}</p>
            ) : null}
            {settings?.phone ? (
              <p className="text-black/80">Phone: {settings.phone}</p>
            ) : null}
            {settings?.gstin ? (
              <p className="font-mono text-[10px] text-black/85">
                GSTIN: {settings.gstin}
              </p>
            ) : null}
          </div>
        </div>
        <div className="space-y-0.5 p-2.5">
          <div className="flex justify-between gap-2">
            <span className="text-black/70">Invoice No:</span>
            <span className="font-mono font-bold">{sale.saleNo}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-black/70">Date:</span>
            <span>{formatDateTime(sale.createdAt)}</span>
          </div>
          {showAssociate && sale.salesAssociateName ? (
            <div className="flex justify-between gap-2">
              <span className="text-black/70">Associate:</span>
              <span>{sale.salesAssociateName}</span>
            </div>
          ) : null}
          <div className="flex justify-between gap-2">
            <span className="text-black/70">Status:</span>
            <span className="font-medium capitalize">
              {sale.dueTotal > 0 ? "Partial / Due" : sale.status}
            </span>
          </div>
        </div>
      </header>

      {sale.customerName || sale.customerPhone || sale.customerGstin ? (
        <section className="border-b border-black/40 px-2.5 py-1.5">
          <span className="font-semibold">Bill To: </span>
          <span>{sale.customerName || "Walk-in Customer"}</span>
          {sale.customerPhone ? <span> · {sale.customerPhone}</span> : null}
          {sale.customerGstin ? (
            <span className="font-mono"> · GSTIN {sale.customerGstin}</span>
          ) : null}
        </section>
      ) : null}

      <table className="w-full border-collapse">
        <thead>
          <tr
            className="border-b border-black/50 text-[9.5px] uppercase"
            style={
              isModern
                ? { backgroundColor: `${accent}14`, color: accent }
                : { backgroundColor: "rgba(0,0,0,0.04)" }
            }
          >
            <th className="w-7 border-r border-black/30 px-1.5 py-1.5 text-center font-semibold">
              #
            </th>
            <th className="border-r border-black/30 px-2 py-1.5 text-left font-semibold">
              Item
            </th>
            <th className="w-12 border-r border-black/30 px-1.5 py-1.5 text-right font-semibold">
              Qty
            </th>
            {showMrpSavings && !isCompact ? (
              <th className="w-16 border-r border-black/30 px-1.5 py-1.5 text-right font-semibold">
                MRP
              </th>
            ) : null}
            <th className="w-18 border-r border-black/30 px-1.5 py-1.5 text-right font-semibold">
              Rate
            </th>
            {!isCompact ? (
              <th className="w-16 border-r border-black/30 px-1.5 py-1.5 text-right font-semibold">
                Disc
              </th>
            ) : null}
            {showGstSplit ? (
              <>
                <th className="w-14 border-r border-black/30 px-1.5 py-1.5 text-right font-semibold">
                  CGST
                </th>
                <th className="w-14 border-r border-black/30 px-1.5 py-1.5 text-right font-semibold">
                  SGST
                </th>
              </>
            ) : (
              <th className="w-16 border-r border-black/30 px-1.5 py-1.5 text-right font-semibold">
                GST
              </th>
            )}
            <th className="w-20 px-2 py-1.5 text-right font-semibold">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {sale.lines.map((line, index) => (
            <tr
              key={line.id}
              className={`border-b border-black/25 ${
                isModern && index % 2 === 1 ? "bg-black/[0.02]" : ""
              }`}
            >
              <td className="border-r border-black/25 px-1.5 py-1.5 text-center tabular-nums">
                {index + 1}
              </td>
              <td className="border-r border-black/25 px-2 py-1.5">
                <p className="font-medium">{line.productName}</p>
                <p className="font-mono text-[9.5px] text-black/70">
                  {line.sku}
                  {line.variantName !== line.productName
                    ? ` · ${line.variantName}`
                    : ""}
                  {line.gstRate > 0 ? ` · ${line.gstRate}%` : ""}
                </p>
              </td>
              <td className="border-r border-black/25 px-1.5 py-1.5 text-right tabular-nums">
                {line.qty}
              </td>
              {showMrpSavings && !isCompact ? (
                <td className="border-r border-black/25 px-1.5 py-1.5 text-right tabular-nums">
                  {line.mrp != null ? formatMoney(line.mrp) : "—"}
                </td>
              ) : null}
              <td className="border-r border-black/25 px-1.5 py-1.5 text-right tabular-nums">
                {formatMoney(line.unitPrice)}
              </td>
              {!isCompact ? (
                <td className="border-r border-black/25 px-1.5 py-1.5 text-right tabular-nums">
                  {line.discountAmount > 0
                    ? formatMoney(line.discountAmount)
                    : "—"}
                </td>
              ) : null}
              {showGstSplit ? (
                <>
                  <td className="border-r border-black/25 px-1.5 py-1.5 text-right tabular-nums">
                    {formatMoney(line.gstAmount / 2)}
                  </td>
                  <td className="border-r border-black/25 px-1.5 py-1.5 text-right tabular-nums">
                    {formatMoney(line.gstAmount / 2)}
                  </td>
                </>
              ) : (
                <td className="border-r border-black/25 px-1.5 py-1.5 text-right tabular-nums">
                  {formatMoney(line.gstAmount)}
                </td>
              )}
              <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                {formatMoney(line.lineTotal)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="grid grid-cols-[1fr_58mm] border-b border-black/40">
        <div className="flex flex-col justify-between gap-2 border-r border-black/40 p-2.5">
          <div className="space-y-1.5">
            {showAmountWords ? (
              <p className="text-[10px]">
                <span className="font-semibold">Amount in Words: </span>
                <span>{amountInWordsINR(sale.grandTotal)}</span>
              </p>
            ) : null}
            <div>
              <p className="text-[9.5px] font-semibold text-black/70 uppercase">
                Payment Details
              </p>
              <div className="mt-0.5 space-y-0.5 tabular-nums">
                {sale.tenders.map((tender) => (
                  <p key={tender.id}>
                    {tender.method.toUpperCase()} · {formatMoney(tender.amount)}
                    {tender.reference ? ` (${tender.reference})` : ""}
                  </p>
                ))}
              </div>
            </div>
            {settings?.bankDetails ? (
              <p className="text-[9.5px] whitespace-pre-line text-black/80">
                <span className="font-semibold">Bank: </span>
                {settings.bankDetails}
              </p>
            ) : null}
            {sale.notes ? (
              <p className="text-black/75">Notes: {sale.notes}</p>
            ) : null}
          </div>

          <div className="flex items-end justify-between gap-2">
            <div className="space-y-1 text-[9.5px] text-black/75">
              {settings?.termsText ? (
                <p className="whitespace-pre-line">
                  <span className="font-semibold text-black/85">Terms: </span>
                  {settings.termsText}
                </p>
              ) : null}
              {settings?.footerNote ? <p>{settings.footerNote}</p> : null}
            </div>
            {showUpiQr && upiQrDataUrl ? (
              <div className="shrink-0 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={upiQrDataUrl}
                  alt="Scan to pay via UPI"
                  className="size-16 border border-black/20 p-0.5"
                />
                <span className="block text-[8px] font-medium text-black/70">
                  Scan &amp; Pay
                </span>
              </div>
            ) : null}
          </div>
        </div>

        <dl className="space-y-1 p-2.5 tabular-nums">
          <div className="flex justify-between">
            <dt className="text-black/75">Taxable</dt>
            <dd>{formatMoney(sale.taxableTotal)}</dd>
          </div>
          {showGstSplit ? (
            <>
              <div className="flex justify-between">
                <dt className="text-black/75">CGST</dt>
                <dd>{formatMoney(sale.gstTotal / 2)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-black/75">SGST</dt>
                <dd>{formatMoney(sale.gstTotal / 2)}</dd>
              </div>
            </>
          ) : (
            <div className="flex justify-between">
              <dt className="text-black/75">GST (incl.)</dt>
              <dd>{formatMoney(sale.gstTotal)}</dd>
            </div>
          )}
          {sale.discountTotal > 0 ? (
            <div className="flex justify-between">
              <dt className="text-black/75">Discount</dt>
              <dd>-{formatMoney(sale.discountTotal)}</dd>
            </div>
          ) : null}
          {sale.extraChargeAmount > 0 ? (
            <div className="flex justify-between">
              <dt className="text-black/75">
                {sale.extraChargeLabel || "Extra charge"}
              </dt>
              <dd>+{formatMoney(sale.extraChargeAmount)}</dd>
            </div>
          ) : null}
          <div
            className="flex justify-between border-t border-black/50 pt-1 text-[12.5px] font-bold"
            style={isModern ? { color: accent } : undefined}
          >
            <dt>Grand Total</dt>
            <dd>{formatMoney(sale.grandTotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-black/75">Paid</dt>
            <dd>{formatMoney(sale.paidTotal)}</dd>
          </div>
          {sale.dueTotal > 0 ? (
            <div className="flex justify-between font-bold text-red-700">
              <dt>Balance Due</dt>
              <dd>{formatMoney(sale.dueTotal)}</dd>
            </div>
          ) : null}
          {showMrpSavings && totalSavings > 0 ? (
            <div className="border-t border-dashed border-black/30 pt-1 text-center text-[9.5px] font-semibold">
              You Saved {formatMoney(totalSavings)}
            </div>
          ) : null}
        </dl>
      </div>

      <footer className="flex items-end justify-between px-3 py-2 text-[9.5px] text-black/75">
        <span>
          {settings?.footerNote?.trim() || "Thank you for your business!"}
        </span>
        <span className="border-t border-black/40 pt-1">{signatureLabel}</span>
      </footer>
    </article>
  );
}
