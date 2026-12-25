import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { requireCapability } from "@/lib/auth/viewer";
import { getPosSettings, getSale } from "@/modules/pos/server";
import { PRINT_FORMATS, parsePrintFormat } from "@/lib/pos-print";
import { ReceiptPrintView } from "@/components/pos/receipt-print-view";
import { backLinkClass } from "@/components/shared/form";
import { AutoPrint } from "./auto-print";
import { PrintPageTrigger } from "./print-trigger";

export default async function SalePrintPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireCapability("pos.read");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const sale = await getSale(id);
  if (!sale) notFound();

  const settings = await getPosSettings(sale.locationId);
  const format = parsePrintFormat(query.format);
  const autoPrint =
    (Array.isArray(query.autoprint) ? query.autoprint[0] : query.autoprint) ===
    "1";

  let upiQrDataUrl: string | null = null;
  if (settings?.upiId && settings.showUpiQr !== false) {
    const payAmount = sale.dueTotal > 0 ? sale.dueTotal : sale.grandTotal;
    const pa = encodeURIComponent(settings.upiId.trim());
    const pn = encodeURIComponent(
      settings.upiPayeeName?.trim() ||
        settings.receiptHeader?.trim() ||
        sale.location.name,
    );
    const tn = encodeURIComponent(`Invoice ${sale.saleNo}`);
    const upiUri = `upi://pay?pa=${pa}&pn=${pn}&am=${payAmount.toFixed(2)}&cu=INR&tn=${tn}`;
    try {
      upiQrDataUrl = await QRCode.toDataURL(upiUri, {
        width: 140,
        margin: 1,
      });
    } catch {
      upiQrDataUrl = null;
    }
  }

  return (
    <div className="space-y-4">
      <AutoPrint enabled={autoPrint} />
      <div className="no-print border-border bg-surface mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
        <Link href={`/pos/sales/${sale.id}`} className={backLinkClass}>
          ← Back to {sale.saleNo}
        </Link>
        <div className="flex flex-wrap items-center gap-1.5">
          {PRINT_FORMATS.map((item) => (
            <Link
              key={item.id}
              href={`/pos/sales/${sale.id}/print?format=${item.id}`}
              className={`rounded-md border px-2.5 py-1 text-[12px] font-medium transition-colors ${
                item.id === format
                  ? "border-accent bg-accent-soft text-accent-foreground"
                  : "border-border bg-surface text-muted-foreground hover:text-foreground"
              }`}
            >
              {item.shortLabel}
            </Link>
          ))}
          <PrintPageTrigger />
        </div>
      </div>

      <ReceiptPrintView
        sale={sale}
        settings={settings}
        format={format}
        upiQrDataUrl={upiQrDataUrl}
      />
    </div>
  );
}
