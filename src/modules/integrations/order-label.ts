import { formatDateTime, formatLabel } from "@/lib/format";

export const MAX_LABELS_PER_JOB = 100;

/** Input the label builder needs — a structural subset of OnlineOrderDetail. */
export type LabelOrder = {
  id: string;
  paymentStatus: string;
  paymentMethod: string;
  total: number;
  orderType: string;
  createdAt: string;
  editBalanceDue: number;
  customerName: string | null;
  customerPhone: string | null;
  address: {
    name: string | null;
    phone: string | null;
    street: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
  };
};

export type OrderLabelModel = {
  id: string;
  ref: string;
  barcodeValue: string;
  qrValue: string;
  createdLabel: string;
  typeLabel: string;
  customerName: string;
  phone: string | null;
  addressLines: string[];
  prepaid: boolean;
  collectAmount: number;
  paymentNote: string;
  websiteHost: string;
};

/** Ids are opaque keys passed to a parameterised query; reject anything that is not a plain id. */
const SAFE_ID = /^[A-Za-z0-9-]{8,64}$/;

export function parseLabelIds(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const part of raw.split(",")) {
    const id = part.trim();
    if (!SAFE_ID.test(id) || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= MAX_LABELS_PER_JOB) break;
  }
  return ids;
}

function addressLines(address: LabelOrder["address"]): string[] {
  const cityLine = [address.city, address.state].filter(Boolean).join(", ");
  const lines = [address.street, cityLine, address.pincode]
    .map((line) => line?.trim())
    .filter((line): line is string => Boolean(line));
  return lines.length > 0 ? lines : ["No address saved"];
}

export function buildOrderLabelModel(
  order: LabelOrder,
  websiteBase?: string | null,
): OrderLabelModel {
  const refunded = order.paymentStatus === "refunded";
  const collectAmount = refunded
    ? 0
    : order.editBalanceDue > 0
      ? order.editBalanceDue
      : order.paymentStatus === "paid"
        ? 0
        : order.total;
  const prepaid = collectAmount === 0;
  const paymentNote = refunded
    ? "Refunded"
    : prepaid
      ? "Nothing to collect"
      : order.paymentMethod.toLowerCase() === "cod"
        ? "Cash on Delivery"
        : formatLabel(order.paymentMethod);

  const ref = order.id.slice(0, 8).toUpperCase();
  const base = websiteBase?.replace(/\/+$/, "") || null;
  let websiteHost = "";
  if (base) {
    try {
      websiteHost = new URL(base).host;
    } catch {
      websiteHost = "";
    }
  }

  return {
    id: order.id,
    ref,
    barcodeValue: ref,
    qrValue: base ? `${base}/track/${order.id}` : order.id,
    createdLabel: formatDateTime(order.createdAt),
    typeLabel: order.orderType === "pickup" ? "PICKUP" : "DELIVERY",
    customerName: order.address.name ?? order.customerName ?? "Guest",
    phone: order.address.phone ?? order.customerPhone,
    addressLines: addressLines(order.address),
    prepaid,
    collectAmount,
    paymentNote,
    websiteHost,
  };
}
