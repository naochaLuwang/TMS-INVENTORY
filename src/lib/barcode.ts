export function findByBarcode<T extends { barcodes: string[] }>(
  items: T[],
  value: string,
): T | undefined {
  const needle = value.trim().toLowerCase();
  if (!needle) return undefined;
  return items.find((item) =>
    item.barcodes.some((barcode) => barcode.trim().toLowerCase() === needle),
  );
}
