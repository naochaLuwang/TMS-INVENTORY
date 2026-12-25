import Link from "next/link";
import QRCode from "qrcode";
import { requireCapability } from "@/lib/auth/viewer";
import { listOnlineOrdersByIds } from "@/modules/integrations/online-orders";
import {
  buildOrderLabelModel,
  parseLabelIds,
} from "@/modules/integrations/order-label";
import { backLinkClass, secondaryLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { OrderLabel } from "./order-label";
import { PrintLabelsButton } from "./print-button";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const LABEL_PRINT_CSS = `
@page { size: 4in 6in; margin: 0; }
@media screen {
  .label-page {
    width: 4in;
    max-width: 100%;
    height: 6in;
    overflow: hidden;
    box-sizing: border-box;
    padding: 0.15in 0.2in;
    border: 1px dashed #cbd5e1;
    background: #fff;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
  }
  .label-page .order-label { width: 100%; height: 100%; }
}
@media print {
  .label-page {
    width: 4in !important;
    max-width: none !important;
    height: 6in !important;
    overflow: hidden;
    box-sizing: border-box;
    padding: 0.15in 0.2in;
    break-after: page;
    page-break-after: always;
    break-inside: avoid;
    border: none !important;
    box-shadow: none !important;
    background: #fff !important;
  }
  .label-page:last-child {
    break-after: auto;
    page-break-after: auto;
  }
  .label-page .order-label,
  .label-page .order-label * {
    color: #000 !important;
    background: transparent !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .label-page img {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
}
`;

export default async function OnlineOrderLabelsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireCapability("pos.read");
  const params = await searchParams;
  const ids = parseLabelIds(firstParam(params.ids));
  const rows = ids.length > 0 ? await listOnlineOrdersByIds(ids) : [];
  const byId = new Map(rows.map((order) => [order.id, order]));
  const ordered = ids
    .map((id) => byId.get(id))
    .filter((order) => order !== undefined);
  const missing = ids.length - ordered.length;
  const website = process.env.WEBSITE_BASE_URL?.replace(/\/$/, "") || null;

  const labels = await Promise.all(
    ordered.map(async (order) => {
      const model = buildOrderLabelModel(order, website);
      const qrDataUrl = await QRCode.toDataURL(model.qrValue, {
        width: 160,
        margin: 1,
      }).catch(() => "");
      return { model, qrDataUrl };
    }),
  );

  const emptyTitle =
    ids.length === 0 ? "No order ids provided" : "No orders found";
  const emptyDescription =
    ids.length === 0
      ? "Open labels from an order row, or use Print labels on the orders list."
      : "The requested orders no longer exist in the online store.";

  return (
    <div>
      <style>{LABEL_PRINT_CSS}</style>

      <div className="no-print space-y-3">
        <Link href="/online-orders" className={backLinkClass}>
          ← Online orders
        </Link>
        <PageHeader
          eyebrow="Online order"
          title={
            labels.length > 0
              ? `${labels.length} label${labels.length === 1 ? "" : "s"}`
              : "Order labels"
          }
          subtitle={`One 4 × 6 in label per page — a single print job.${
            missing > 0
              ? ` · ${missing} order${missing === 1 ? "" : "s"} not found`
              : ""
          }`}
          actions={<PrintLabelsButton count={labels.length} />}
        />
        {labels.length === 0 ? (
          <EmptyState
            title={emptyTitle}
            description={emptyDescription}
            action={
              <Link href="/online-orders" className={secondaryLinkClass}>
                Back to orders
              </Link>
            }
          />
        ) : null}
      </div>

      {labels.length > 0 ? (
        <div className="mt-4 flex flex-col items-center gap-4 print:mt-0 print:gap-0">
          {labels.map(({ model, qrDataUrl }) => (
            <div key={model.id} className="label-page">
              <OrderLabel model={model} qrDataUrl={qrDataUrl} />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
