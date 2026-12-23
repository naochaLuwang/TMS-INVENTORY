import type { PosSettings, SaleDetail } from "@/modules/pos/server";

export type ThermalWidth = "58mm" | "80mm";

function columnsForWidth(width: ThermalWidth): number {
  return width === "58mm" ? 32 : 48;
}

function money(n: number): string {
  return `Rs.${n.toFixed(2)}`;
}

function padRow(left: string, right: string, cols: number): string {
  const maxLeft = Math.max(1, cols - right.length - 1);
  const clippedLeft = left.length > maxLeft ? left.slice(0, maxLeft) : left;
  const spaces = Math.max(1, cols - clippedLeft.length - right.length);
  return `${clippedLeft}${" ".repeat(spaces)}${right}`;
}

function wrapText(text: string, cols: number): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const lines: string[] = [];
  for (let i = 0; i < clean.length; i += cols) {
    lines.push(clean.slice(i, i + cols));
  }
  return lines;
}

export function buildEscPosReceiptText(
  sale: SaleDetail,
  settings: PosSettings | null,
  width: ThermalWidth,
): string {
  const cols = columnsForWidth(width);
  const hr = "-".repeat(cols);
  const lines: string[] = [];

  const storeTitle = settings?.receiptHeader?.trim() || "THE MAKEUP STORE";
  lines.push(storeTitle);
  lines.push(`${sale.location.code} - ${sale.location.name}`);
  if (settings?.gstin) lines.push(`GSTIN: ${settings.gstin}`);
  if (settings?.phone) lines.push(`Ph: ${settings.phone}`);
  lines.push(hr);

  lines.push(padRow(`Bill: ${sale.saleNo}`, sale.status.toUpperCase(), cols));
  lines.push(
    new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(sale.createdAt)),
  );
  if (sale.customerName) {
    lines.push(
      `Cust: ${sale.customerName}${sale.customerPhone ? ` (${sale.customerPhone})` : ""}`,
    );
  }
  if (sale.salesAssociateName) {
    lines.push(`Assoc: ${sale.salesAssociateName}`);
  }
  lines.push(hr);

  for (const line of sale.lines) {
    const title = `${line.productName}${line.variantName && line.variantName !== "Default" ? ` (${line.variantName})` : ""}`;
    lines.push(...wrapText(title, cols));
    const qtyRate = `${line.qty} x ${line.unitPrice.toFixed(2)}${line.discountAmount > 0 ? ` (-${line.discountAmount.toFixed(2)})` : ""}`;
    lines.push(padRow(qtyRate, money(line.lineTotal), cols));
  }

  lines.push(hr);
  const subtotal =
    sale.grandTotal + sale.discountTotal - sale.extraChargeAmount;
  lines.push(padRow("Subtotal", money(subtotal), cols));
  if (sale.discountTotal > 0) {
    lines.push(padRow("Discount", `-${money(sale.discountTotal)}`, cols));
  }
  if (sale.extraChargeAmount > 0) {
    lines.push(
      padRow(
        sale.extraChargeLabel || "Extra charge",
        money(sale.extraChargeAmount),
        cols,
      ),
    );
  }
  if (sale.gstTotal > 0) {
    lines.push(padRow("Incl. GST", money(sale.gstTotal), cols));
  }
  lines.push(padRow("GRAND TOTAL", money(sale.grandTotal), cols));
  lines.push(hr);

  for (const t of sale.tenders) {
    lines.push(padRow(t.method.toUpperCase(), money(t.amount), cols));
  }
  if (sale.dueTotal > 0) {
    lines.push(padRow("BALANCE DUE", money(sale.dueTotal), cols));
  }

  lines.push(hr);
  if (settings?.footerNote) {
    lines.push(...wrapText(settings.footerNote, cols));
  } else {
    lines.push("Thank you for shopping with us!");
  }

  return lines.join("\n");
}

/** Builds a raw ESC/POS byte payload (init + centered header + receipt + feed + cut) encoded as base64. */
export function buildEscPosReceiptBase64(
  sale: SaleDetail,
  settings: PosSettings | null,
  width: ThermalWidth,
): string {
  const text = buildEscPosReceiptText(sale, settings, width);
  const bytes: number[] = [
    0x1b,
    0x40, // ESC @ (Initialize printer)
    0x1b,
    0x61,
    0x00, // Left align
  ];

  // Replace non-ASCII characters (like ₹ or –) cleanly for thermal printers
  const ascii = text
    .replace(/₹/g, "Rs.")
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7e\n]/g, " ");

  for (let i = 0; i < ascii.length; i++) {
    bytes.push(ascii.charCodeAt(i));
  }

  // Feed 4 lines & partial cut (GS V 66 3)
  bytes.push(0x0a, 0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x42, 0x03);

  const uint8 = new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < uint8.length; i++) {
    binary += String.fromCharCode(uint8[i]);
  }
  if (typeof btoa === "function") {
    return btoa(binary);
  }
  return Buffer.from(uint8).toString("base64");
}
