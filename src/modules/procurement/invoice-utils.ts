import type { VariantOption } from "./server";

export type InvoiceLineDraft = {
  key: string;
  variantId: string;
  qty: string;
  damagedQty: string;
  unitCost: string;
  sellingPrice?: string;
  batchNo: string;
  expiryDate: string;
  manufacturedOn: string;
};

export type InvoiceHeaderDraft = {
  supplierId: string;
  locationId: string;
  receiptDate: string;
  supplierInvoiceNo: string;
  supplierInvoiceDate: string;
  landedCostMethod: "by_value" | "by_qty";
  freightCost: string;
  dutyCost: string;
  otherCharges: string;
  notes: string;
};

export type LineComputation = {
  key: string;
  qty: number;
  damagedQty: number;
  acceptedQty: number;
  unitCost: number;
  lineSubtotal: number;
  landedShare: number;
  landedUnitCost: number;
  hasCostVariance: boolean;
  costVariancePct: number | null;
};

export type InvoiceTotals = {
  lineCount: number;
  totalQty: number;
  totalAccepted: number;
  totalDamaged: number;
  subtotal: number;
  freightCost: number;
  dutyCost: number;
  otherCharges: number;
  landedCharges: number;
  grandTotal: number;
  byLine: Record<string, LineComputation>;
};

export type LineErrors = Partial<
  Record<
    | "variantId"
    | "qty"
    | "damagedQty"
    | "unitCost"
    | "sellingPrice"
    | "batchNo"
    | "expiryDate"
    | "manufacturedOn",
    string
  >
>;

export type InvoiceValidation = {
  headerErrors: Partial<
    Record<
      | "supplierId"
      | "locationId"
      | "supplierInvoiceNo"
      | "supplierInvoiceDate"
      | "receiptDate"
      | "freightCost"
      | "dutyCost"
      | "otherCharges",
      string
    >
  >;
  lineErrors: Record<string, LineErrors>;
  summary: string[];
  isValid: boolean;
};

export type ParsedPasteRow = {
  rowNumber: number;
  rawCode: string;
  variant: VariantOption;
  qty: number;
  unitCost: number | null;
  batchNo: string;
  expiryDate: string;
  damagedQty: number;
  manufacturedOn: string;
};

export type PasteIssue = {
  rowNumber: number;
  raw: string;
  reason: string;
};

export type PasteParseResult = {
  matched: ParsedPasteRow[];
  issues: PasteIssue[];
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const INTEGER_RE = /^\d+$/;
const DECIMAL_RE = /^\d+(\.\d{1,4})?$/;
const COST_VARIANCE_THRESHOLD = 0.15;

/** Round half-up using decimal shifting to match Postgres numeric round(). */
export function roundHalfUp(value: number, decimals: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  const scaled = value * factor;
  // Tiny epsilon guards decimal representation artifacts like 1.005 * 100 = 100.49999999999999.
  return Math.floor(scaled + 0.5 + 1e-9) / factor;
}

/**
 * Clean display label for the flattened catalogue (one product = one SKU).
 * Avoids repeating the product name when variant name matches it or is "Default".
 */
export function variantDisplayName(
  variant: Pick<VariantOption, "productName" | "name">,
): string {
  const product = variant.productName.trim();
  const name = variant.name.trim();
  if (!product) return name;
  if (!name) return product;
  if (
    name.toLowerCase() === product.toLowerCase() ||
    name.toLowerCase() === "default"
  ) {
    return product;
  }
  return `${product} · ${name}`;
}

export function variantDisplayLabel(
  variant: Pick<VariantOption, "sku" | "productName" | "name">,
): string {
  return `${variant.sku} · ${variantDisplayName(variant)}`;
}

function parseNonNegativeMoney(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return 0;
  if (!DECIMAL_RE.test(trimmed)) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function parseStrictInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!INTEGER_RE.test(trimmed)) return null;
  const num = Number(trimmed);
  return Number.isSafeInteger(num) ? num : null;
}

export function computeInvoiceTotals(
  lines: InvoiceLineDraft[],
  charges: {
    freightCost: string;
    dutyCost: string;
    otherCharges: string;
    landedCostMethod: "by_value" | "by_qty";
  },
  variantById: Map<string, VariantOption>,
): InvoiceTotals {
  const freightCost = parseNonNegativeMoney(charges.freightCost) ?? 0;
  const dutyCost = parseNonNegativeMoney(charges.dutyCost) ?? 0;
  const otherCharges = parseNonNegativeMoney(charges.otherCharges) ?? 0;
  const landedCharges = roundHalfUp(freightCost + dutyCost + otherCharges, 2);

  const activeLines = lines.filter((line) => line.variantId !== "");

  let totalQty = 0;
  let totalAccepted = 0;
  let totalDamaged = 0;
  let subtotalRaw = 0;
  let acceptedValue = 0;
  let acceptedQtySum = 0;

  const staged = activeLines.map((line) => {
    const qtyVal = parseStrictInt(line.qty) ?? 0;
    const dmgRaw =
      line.damagedQty.trim() === ""
        ? 0
        : (parseStrictInt(line.damagedQty) ?? 0);
    const dmgVal = Math.max(0, dmgRaw);
    const accepted = Math.max(0, qtyVal - dmgVal);
    const unitCost = parseNonNegativeMoney(line.unitCost) ?? 0;
    const lineSubtotal = roundHalfUp(qtyVal * unitCost, 2);

    totalQty += qtyVal;
    totalAccepted += accepted;
    totalDamaged += dmgVal;
    subtotalRaw += qtyVal * unitCost;
    if (accepted > 0) {
      acceptedValue += accepted * unitCost;
      acceptedQtySum += accepted;
    }

    return { line, qtyVal, dmgVal, accepted, unitCost, lineSubtotal };
  });

  const byLine: Record<string, LineComputation> = {};

  for (const item of staged) {
    let landedShare = 0;
    if (landedCharges > 0 && item.accepted > 0) {
      if (charges.landedCostMethod === "by_qty" && acceptedQtySum > 0) {
        landedShare = roundHalfUp(
          (landedCharges * item.accepted) / acceptedQtySum,
          4,
        );
      } else if (acceptedValue > 0) {
        landedShare = roundHalfUp(
          (landedCharges * item.accepted * item.unitCost) / acceptedValue,
          4,
        );
      }
    }
    const landedUnitCost = roundHalfUp(
      item.unitCost + (item.accepted > 0 ? landedShare / item.accepted : 0),
      4,
    );

    const variant = variantById.get(item.line.variantId);
    const defaultCost = variant?.defaultCost ?? null;
    let hasCostVariance = false;
    let costVariancePct: number | null = null;
    if (
      item.line.unitCost.trim() !== "" &&
      defaultCost != null &&
      defaultCost > 0
    ) {
      const diff = (item.unitCost - defaultCost) / defaultCost;
      costVariancePct = roundHalfUp(diff * 100, 1);
      hasCostVariance = Math.abs(diff) > COST_VARIANCE_THRESHOLD;
    }

    byLine[item.line.key] = {
      key: item.line.key,
      qty: item.qtyVal,
      damagedQty: item.dmgVal,
      acceptedQty: item.accepted,
      unitCost: item.unitCost,
      lineSubtotal: item.lineSubtotal,
      landedShare,
      landedUnitCost,
      hasCostVariance,
      costVariancePct,
    };
  }

  const subtotal = roundHalfUp(subtotalRaw, 2);
  const grandTotal = roundHalfUp(subtotal + landedCharges, 2);

  return {
    lineCount: activeLines.length,
    totalQty,
    totalAccepted,
    totalDamaged,
    subtotal,
    freightCost,
    dutyCost,
    otherCharges,
    landedCharges,
    grandTotal,
    byLine,
  };
}

export function validateInvoiceDraft(
  header: InvoiceHeaderDraft,
  lines: InvoiceLineDraft[],
  variantById: Map<string, VariantOption>,
): InvoiceValidation {
  const headerErrors: InvoiceValidation["headerErrors"] = {};
  const lineErrors: Record<string, LineErrors> = {};
  const summary: string[] = [];

  if (!header.supplierId) {
    headerErrors.supplierId = "Select a supplier.";
    summary.push("Supplier is required.");
  }
  if (!header.locationId) {
    headerErrors.locationId = "Select a receiving location.";
    summary.push("Receiving location is required.");
  }
  if (!header.supplierInvoiceNo.trim()) {
    headerErrors.supplierInvoiceNo = "Enter the supplier invoice number.";
    summary.push("Supplier invoice number is required.");
  } else if (header.supplierInvoiceNo.trim().length > 80) {
    headerErrors.supplierInvoiceNo = "Keep under 80 characters.";
    summary.push("Supplier invoice number is too long.");
  }
  if (!DATE_RE.test(header.supplierInvoiceDate)) {
    headerErrors.supplierInvoiceDate = "Enter a valid invoice date.";
    summary.push("Supplier invoice date is required.");
  }
  if (header.receiptDate && !DATE_RE.test(header.receiptDate)) {
    headerErrors.receiptDate = "Use YYYY-MM-DD format.";
    summary.push("Receipt date is invalid.");
  }
  if (parseNonNegativeMoney(header.freightCost) === null) {
    headerErrors.freightCost = "Enter a valid non-negative amount.";
    summary.push("Freight cost is invalid.");
  }
  if (parseNonNegativeMoney(header.dutyCost) === null) {
    headerErrors.dutyCost = "Enter a valid non-negative amount.";
    summary.push("Duty cost is invalid.");
  }
  if (parseNonNegativeMoney(header.otherCharges) === null) {
    headerErrors.otherCharges = "Enter a valid non-negative amount.";
    summary.push("Other charges are invalid.");
  }

  const activeLines = lines.filter((line) => line.variantId !== "");
  if (activeLines.length === 0) {
    summary.push("Add at least one product line.");
  }

  let linesWithIssues = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.variantId) continue;

    const errs: LineErrors = {};
    const variant = variantById.get(line.variantId);
    const qty = parseStrictInt(line.qty);
    const dmg =
      line.damagedQty.trim() === "" ? 0 : parseStrictInt(line.damagedQty);
    const costRaw = line.unitCost.trim();
    const cost = costRaw === "" ? null : parseNonNegativeMoney(costRaw);

    if (qty === null || qty <= 0) {
      errs.qty = "Whole number > 0.";
    }
    if (dmg === null || dmg < 0) {
      errs.damagedQty = "Whole number >= 0.";
    } else if (qty !== null && dmg > qty) {
      errs.damagedQty = `Cannot exceed qty (${qty}).`;
    }
    if (costRaw === "" || cost === null) {
      errs.unitCost = "Enter cost (>= 0, max 4 dp).";
    }
    const sellRaw = (line.sellingPrice ?? "").trim();
    if (sellRaw !== "") {
      const sell = Number(sellRaw);
      if (
        !Number.isFinite(sell) ||
        sell < 0 ||
        sell > 100_000_000 ||
        !/^\d+(\.\d{1,2})?$/.test(sellRaw)
      ) {
        errs.sellingPrice = "Enter sell price (>= 0, max 2 dp).";
      }
    }
    if (variant?.trackBatches && !line.batchNo.trim()) {
      errs.batchNo = "Batch no. required.";
    } else if (line.batchNo.trim().length > 80) {
      errs.batchNo = "Max 80 characters.";
    }
    if (variant?.trackExpiry && !DATE_RE.test(line.expiryDate.trim())) {
      errs.expiryDate = "Expiry date required.";
    } else if (
      line.expiryDate.trim() !== "" &&
      !DATE_RE.test(line.expiryDate.trim())
    ) {
      errs.expiryDate = "Use YYYY-MM-DD.";
    }
    if (
      line.manufacturedOn.trim() !== "" &&
      !DATE_RE.test(line.manufacturedOn.trim())
    ) {
      errs.manufacturedOn = "Use YYYY-MM-DD.";
    }

    if (Object.keys(errs).length > 0) {
      lineErrors[line.key] = errs;
      linesWithIssues += 1;
    }
  }

  if (linesWithIssues > 0) {
    summary.push(
      `${linesWithIssues} line${linesWithIssues === 1 ? "" : "s"} need attention.`,
    );
  }

  return {
    headerErrors,
    lineErrors,
    summary,
    isValid: summary.length === 0,
  };
}

function splitPasteRow(line: string): string[] {
  if (line.includes("\t")) return line.split("\t").map((cell) => cell.trim());
  // Simple CSV split handling quoted values.
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function looksLikeHeader(cells: string[]): boolean {
  const joined = cells.join(" ").toLowerCase();
  return (
    (joined.includes("sku") || joined.includes("barcode")) &&
    (joined.includes("qty") || joined.includes("quantity"))
  );
}

function normalizeDateCell(raw: string): string | null {
  const value = raw.trim();
  if (!value) return "";
  if (DATE_RE.test(value)) return value;
  // Support DD/MM/YYYY or DD-MM-YYYY (common in Indian supplier sheets).
  const dmy = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }
  return null;
}

/**
 * Parses pasted Excel/TSV or CSV rows into invoice line drafts.
 * Expected column order (without header):
 *   SKU/Barcode | Qty | Cost (opt) | Batch (opt) | Expiry (opt) | Damaged (opt) | Mfg (opt)
 * When a header row is detected, columns are mapped by name.
 */
export function parseInvoicePaste(
  text: string,
  variants: VariantOption[],
): PasteParseResult {
  const lines = text
    .split(/\r?\n/)
    .map((row) => row.trimEnd())
    .filter((row) => row.trim().length > 0);

  if (lines.length === 0) return { matched: [], issues: [] };

  const lookup = new Map<string, VariantOption>();
  for (const variant of variants) {
    lookup.set(variant.sku.trim().toLowerCase(), variant);
    for (const barcode of variant.barcodes) {
      const key = barcode.trim().toLowerCase();
      if (key && !lookup.has(key)) lookup.set(key, variant);
    }
  }

  let startIndex = 0;
  let colMap = {
    code: 0,
    qty: 1,
    cost: 2,
    batch: 3,
    expiry: 4,
    damaged: 5,
    mfg: 6,
  };

  const firstCells = splitPasteRow(lines[0]);
  if (looksLikeHeader(firstCells)) {
    startIndex = 1;
    const find = (patterns: string[]) =>
      firstCells.findIndex((cell) => {
        const lower = cell.toLowerCase();
        return patterns.some((p) => lower.includes(p));
      });
    colMap = {
      code: Math.max(0, find(["sku", "barcode", "code"])),
      qty: find(["qty", "quantity"]),
      cost: find(["cost", "rate", "price"]),
      batch: find(["batch", "lot"]),
      expiry: find(["expiry", "exp"]),
      damaged: find(["damaged", "dmg"]),
      mfg: find(["mfg", "manufactur"]),
    };
  }

  const matched: ParsedPasteRow[] = [];
  const issues: PasteIssue[] = [];

  for (let i = startIndex; i < lines.length; i += 1) {
    const rowNumber = i + 1;
    const raw = lines[i];
    const cells = splitPasteRow(raw);
    const get = (idx: number) => (idx >= 0 ? (cells[idx] ?? "").trim() : "");

    const rawCode = get(colMap.code);
    if (!rawCode) {
      issues.push({ rowNumber, raw, reason: "Missing SKU or barcode." });
      continue;
    }

    const variant = lookup.get(rawCode.toLowerCase());
    if (!variant) {
      issues.push({
        rowNumber,
        raw,
        reason: `No active product matches "${rawCode}".`,
      });
      continue;
    }

    const rawQty = get(colMap.qty);
    const qty = parseStrictInt(rawQty);
    if (qty === null || qty <= 0) {
      issues.push({
        rowNumber,
        raw,
        reason: `Invalid quantity "${rawQty || "(blank)"}".`,
      });
      continue;
    }

    const rawCost = get(colMap.cost);
    let unitCost: number | null = variant.defaultCost;
    if (rawCost !== "") {
      const cleaned = rawCost.replace(/[₹,\s]/g, "");
      const parsedCost = parseNonNegativeMoney(cleaned);
      if (parsedCost === null) {
        issues.push({
          rowNumber,
          raw,
          reason: `Invalid unit cost "${rawCost}".`,
        });
        continue;
      }
      unitCost = parsedCost;
    }

    const rawDamaged = get(colMap.damaged);
    const damagedQty = rawDamaged === "" ? 0 : parseStrictInt(rawDamaged);
    if (damagedQty === null || damagedQty < 0 || damagedQty > qty) {
      issues.push({
        rowNumber,
        raw,
        reason: `Invalid damaged qty "${rawDamaged}".`,
      });
      continue;
    }

    const expiryRaw = get(colMap.expiry);
    const expiryDate = normalizeDateCell(expiryRaw);
    if (expiryDate === null) {
      issues.push({
        rowNumber,
        raw,
        reason: `Invalid expiry date "${expiryRaw}". Use YYYY-MM-DD or DD/MM/YYYY.`,
      });
      continue;
    }

    const mfgRaw = get(colMap.mfg);
    const manufacturedOn = normalizeDateCell(mfgRaw);
    if (manufacturedOn === null) {
      issues.push({
        rowNumber,
        raw,
        reason: `Invalid mfg date "${mfgRaw}". Use YYYY-MM-DD or DD/MM/YYYY.`,
      });
      continue;
    }

    matched.push({
      rowNumber,
      rawCode,
      variant,
      qty,
      unitCost,
      batchNo: get(colMap.batch),
      expiryDate,
      damagedQty,
      manufacturedOn,
    });
  }

  return { matched, issues };
}
