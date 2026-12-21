export type PrintFormat = "80mm" | "58mm" | "a5" | "a4";

export const PRINT_FORMATS: {
  id: PrintFormat;
  label: string;
  shortLabel: string;
  hint: string;
}[] = [
  {
    id: "80mm",
    label: "Thermal 80mm (3-inch)",
    shortLabel: "80mm",
    hint: "Standard POS roll",
  },
  {
    id: "58mm",
    label: "Thermal 58mm (2-inch)",
    shortLabel: "58mm",
    hint: "Compact POS roll",
  },
  {
    id: "a5",
    label: "BillBook A5 (Half-A4)",
    shortLabel: "A5 BillBook",
    hint: "148 × 210 mm",
  },
  {
    id: "a4",
    label: "A4 Invoice",
    shortLabel: "A4",
    hint: "210 × 297 mm",
  },
];

export const DEFAULT_PRINT_FORMAT: PrintFormat = "80mm";
export const PRINT_FORMAT_STORAGE_KEY = "tms:pos:print-format";

export function parsePrintFormat(
  value: string | string[] | null | undefined,
): PrintFormat {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === "80mm" || raw === "58mm" || raw === "a5" || raw === "a4") {
    return raw;
  }
  return DEFAULT_PRINT_FORMAT;
}
