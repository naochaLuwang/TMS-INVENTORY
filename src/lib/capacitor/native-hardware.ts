"use client";

export const BT_PRINTER_ADDRESS_KEY = "tms:pos:bt-printer-address";
export const BT_PRINTER_NAME_KEY = "tms:pos:bt-printer-name";

export type PairedBluetoothPrinter = {
  name: string;
  address: string;
};

type CapacitorPlugins = {
  TmsScanner?: {
    scanBarcode: () => Promise<{ value: string }>;
  };
  TmsPrinter?: {
    listPairedPrinters: () => Promise<{ printers: PairedBluetoothPrinter[] }>;
    printEscPos: (opts: {
      address: string;
      base64: string;
    }) => Promise<{ ok: boolean }>;
  };
};

function getCapacitorPlugins(): CapacitorPlugins | null {
  if (typeof window === "undefined") return null;
  const cap = (
    window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        Plugins?: CapacitorPlugins;
      };
    }
  ).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins ?? null;
}

export function hasNativeScanner(): boolean {
  return Boolean(getCapacitorPlugins()?.TmsScanner?.scanBarcode);
}

export function hasNativePrinter(): boolean {
  return Boolean(getCapacitorPlugins()?.TmsPrinter?.printEscPos);
}

export async function scanNativeBarcode(): Promise<string> {
  const scanner = getCapacitorPlugins()?.TmsScanner;
  if (!scanner) {
    throw new Error("Native scanner is only available inside the Android app.");
  }
  const result = await scanner.scanBarcode();
  return result.value;
}

export async function listPairedBluetoothPrinters(): Promise<
  PairedBluetoothPrinter[]
> {
  const printer = getCapacitorPlugins()?.TmsPrinter;
  if (!printer) return [];
  const res = await printer.listPairedPrinters();
  return res.printers ?? [];
}

export async function printEscPosToBluetooth(opts: {
  address: string;
  base64: string;
}): Promise<void> {
  const printer = getCapacitorPlugins()?.TmsPrinter;
  if (!printer) {
    throw new Error(
      "Bluetooth thermal printing is only available in the Android app.",
    );
  }
  await printer.printEscPos(opts);
}

export function getSavedBluetoothPrinter(): PairedBluetoothPrinter | null {
  if (typeof window === "undefined") return null;
  try {
    const address = window.localStorage.getItem(BT_PRINTER_ADDRESS_KEY);
    if (!address) return null;
    const name =
      window.localStorage.getItem(BT_PRINTER_NAME_KEY) || "Bluetooth Printer";
    return { address, name };
  } catch {
    return null;
  }
}

export function saveBluetoothPrinter(printer: PairedBluetoothPrinter | null) {
  if (typeof window === "undefined") return;
  try {
    if (!printer) {
      window.localStorage.removeItem(BT_PRINTER_ADDRESS_KEY);
      window.localStorage.removeItem(BT_PRINTER_NAME_KEY);
    } else {
      window.localStorage.setItem(BT_PRINTER_ADDRESS_KEY, printer.address);
      window.localStorage.setItem(BT_PRINTER_NAME_KEY, printer.name);
    }
  } catch {
    // Ignore storage failures
  }
}
