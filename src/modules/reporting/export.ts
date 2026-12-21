import * as XLSX from "xlsx";

export type ExportColumn = { key: string; header: string };
export type ExportRow = Record<string, unknown>;

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

function csvField(value: unknown): string {
  const text = cellText(value);
  // Spreadsheet formula injection guard: strings only, so signed numbers and
  // negative quantities are exported untouched.
  const guarded =
    typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(guarded)
    ? `"${guarded.replaceAll('"', '""')}"`
    : guarded;
}

export function toCsv(
  columns: ExportColumn[],
  rows: readonly ExportRow[],
): string {
  const header = columns.map((column) => csvField(column.header)).join(",");
  const lines = rows.map((row) =>
    columns.map((column) => csvField(row[column.key])).join(","),
  );
  return `${[header, ...lines].join("\r\n")}\r\n`;
}

export function toXlsx(
  columns: ExportColumn[],
  rows: readonly ExportRow[],
  sheetName: string,
): Uint8Array {
  const data = [
    columns.map((column) => column.header),
    ...rows.map((row) =>
      columns.map((column) => {
        const value = row[column.key];
        return value === null || value === undefined ? "" : value;
      }),
    ),
  ];
  const sheet = XLSX.utils.aoa_to_sheet(data);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, sheetName.slice(0, 31));
  const output = XLSX.write(book, { type: "array", bookType: "xlsx" });
  return new Uint8Array(output as ArrayBuffer);
}

export function toMultiSheetXlsx(
  sheets: readonly {
    name: string;
    columns: ExportColumn[];
    rows: readonly ExportRow[];
  }[],
): Uint8Array {
  const book = XLSX.utils.book_new();
  for (const s of sheets) {
    const data = [
      s.columns.map((column) => column.header),
      ...s.rows.map((row) =>
        s.columns.map((column) => {
          const value = row[column.key];
          return value === null || value === undefined ? "" : value;
        }),
      ),
    ];
    const sheet = XLSX.utils.aoa_to_sheet(data);
    XLSX.utils.book_append_sheet(book, sheet, s.name.slice(0, 31));
  }
  const output = XLSX.write(book, { type: "array", bookType: "xlsx" });
  return new Uint8Array(output as ArrayBuffer);
}
