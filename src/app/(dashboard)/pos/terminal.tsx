"use client";

import {
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Camera,
  CameraOff,
  Minus,
  Pause,
  Play,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  DEFAULT_PRINT_FORMAT,
  PRINT_FORMATS,
  PRINT_FORMAT_STORAGE_KEY,
  parsePrintFormat,
  type PrintFormat,
} from "@/lib/pos-print";
import { completeSaleAction, type FormState } from "@/modules/pos/actions";
import { CustomerPicker, type CustomerChoice } from "./customer-picker";
import type {
  PosProduct,
  PosSalesAssociateOption,
  PosSettings,
} from "@/modules/pos/server";
import {
  cartTotals,
  lineTotals,
  round2,
  tenderTotals,
} from "@/modules/pos/totals";
import { formatDate, formatMoney } from "@/lib/format";
import { BatchChooser, PosProductKey } from "./batch-chooser";
import {
  FormError,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  selectClass,
} from "@/components/shared/form";
import { Panel } from "@/components/ui/panel";

const initialState: FormState = {};
const NEAR_EXPIRY_DAYS = 90;
const LOW_STOCK_THRESHOLD = 3;
const QUICK_CASH = [100, 500, 2000] as const;
const METHODS: TenderRow["method"][] = ["cash", "upi", "card"];

type TenderRow = {
  method: "cash" | "upi" | "card";
  amount: string;
  reference: string;
};

type CartLine = {
  key: string;
  variantId: string;
  batchId: string | null;
  batchNo: string | null;
  expiryDate: string | null;
  sku: string;
  productName: string;
  variantName: string;
  gstRate: number;
  catalogPrice: number;
  available: number;
  qty: number;
  unitPrice: string;
  discount: string;
};

type HeldBill = {
  id: string;
  savedAt: string;
  label: string;
  cart: CartLine[];
  customer: CustomerChoice | null;
  salesAssociateId: string;
  billDiscountType: "none" | "amount" | "percent";
  billDiscountValue: string;
  extraChargeAmount: string;
  extraChargeLabel: string;
  notes: string;
  tenders: TenderRow[];
};

type Detector = {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
};
type DetectorConstructor = new (options?: { formats?: string[] }) => Detector;

const compactLabelClass =
  "text-muted-foreground block text-[10px] font-medium tracking-[0.08em] uppercase";

function BillField({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={htmlFor} className={compactLabelClass}>
        {label}
      </label>
      <div className="mt-1">{children}</div>
    </div>
  );
}

function distinctVariant(product: {
  productName: string;
  variantName: string;
}) {
  const v = product.variantName.trim();
  const p = product.productName.trim();
  if (
    !v ||
    v.toLowerCase() === p.toLowerCase() ||
    v.toLowerCase() === "default"
  ) {
    return null;
  }
  return v;
}

function daysUntil(dateStr: string | null, todayIst: string): number | null {
  if (!dateStr) return null;
  const target = Date.parse(`${dateStr}T00:00:00Z`);
  const today = Date.parse(`${todayIst}T00:00:00Z`);
  if (!Number.isFinite(target) || !Number.isFinite(today)) return null;
  return Math.round((target - today) / 86_400_000);
}

function storageKey(locationId: string) {
  return `tms-pos-held:${locationId}`;
}

function loadHeldBills(locationId: string): HeldBill[] {
  try {
    const raw = window.localStorage.getItem(storageKey(locationId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HeldBill[]) : [];
  } catch {
    return [];
  }
}

function saveHeldBills(locationId: string, bills: HeldBill[]) {
  try {
    window.localStorage.setItem(storageKey(locationId), JSON.stringify(bills));
  } catch {
    // Ignore quota / privacy mode failures.
  }
}

function playScanBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.07);
    window.setTimeout(() => void ctx.close(), 150);
  } catch {
    // Ignore autoplay restrictions.
  }
}

export function PosTerminal({
  locationId,
  products,
  associates,
  settings,
  canDiscount,
  canOverride,
  todayIst,
}: {
  locationId: string;
  products: PosProduct[];
  associates: PosSalesAssociateOption[];
  settings: PosSettings | null;
  canDiscount: boolean;
  canOverride: boolean;
  todayIst: string;
}) {
  const [state, action, pending] = useActionState(
    completeSaleAction,
    initialState,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const payRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const runningRef = useRef(false);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);

  const [search, setSearch] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string>();
  const [scanNotice, setScanNotice] = useState<string>();
  const [choices, setChoices] = useState<PosProduct[] | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customer, setCustomer] = useState<CustomerChoice | null>(null);
  const [salesAssociateId, setSalesAssociateId] = useState("");
  const [billDiscountType, setBillDiscountType] = useState<
    "none" | "amount" | "percent"
  >("none");
  const [billDiscountValue, setBillDiscountValue] = useState("");
  const [extraChargeAmount, setExtraChargeAmount] = useState("");
  const [extraChargeLabel, setExtraChargeLabel] = useState("");
  const [notes, setNotes] = useState("");
  const [cashReceived, setCashReceived] = useState("");
  const [tenders, setTenders] = useState<TenderRow[]>([
    { method: "cash", amount: "", reference: "" },
  ]);
  const [heldBills, setHeldBills] = useState<HeldBill[]>([]);
  const [heldOpen, setHeldOpen] = useState(false);
  const [printFormat, setPrintFormat] =
    useState<PrintFormat>(DEFAULT_PRINT_FORMAT);

  // Hydrate location-scoped held bills and print preference safely after mount.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setHeldBills(loadHeldBills(locationId));
      try {
        const saved = window.localStorage.getItem(PRINT_FORMAT_STORAGE_KEY);
        if (saved) setPrintFormat(parsePrintFormat(saved));
      } catch {
        // Ignore storage failures in private browsing.
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [locationId]);

  useEffect(() => {
    return () => {
      runningRef.current = false;
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const productsByVariant = useMemo(() => {
    const map = new Map<string, PosProduct[]>();
    for (const product of products) {
      const list = map.get(product.variantId);
      if (list) list.push(product);
      else map.set(product.variantId, [product]);
    }
    return map;
  }, [products]);

  const needle = search.trim().toLowerCase();
  const groupedMatches = useMemo(() => {
    if (!needle) return [];
    const byVariant = new Map<string, PosProduct[]>();
    for (const product of products) {
      const haystack =
        `${product.sku} ${product.productName} ${product.variantName} ${product.batchNo ?? ""} ${product.barcodes.join(" ")}`.toLowerCase();
      if (!haystack.includes(needle)) continue;
      const list = byVariant.get(product.variantId);
      if (list) list.push(product);
      else byVariant.set(product.variantId, [product]);
    }
    return [...byVariant.entries()].slice(0, 10).map(([variantId, batches]) => {
      const distinctPrices = new Set(
        batches.filter((b) => b.price !== null).map((b) => b.price),
      );
      return {
        variantId,
        primary: batches[0],
        batches,
        totalAvailable: batches.reduce((sum, b) => sum + b.available, 0),
        hasMultiplePrices: distinctPrices.size > 1,
      };
    });
  }, [needle, products]);

  const priced = useMemo(
    () =>
      cart.map((line) => ({
        ...line,
        qty: line.qty,
        unitPrice: Number(line.unitPrice) || 0,
        discount: canDiscount ? Number(line.discount) || 0 : 0,
      })),
    [canDiscount, cart],
  );

  const effectiveBillDiscountType =
    canDiscount && billDiscountType !== "none" ? billDiscountType : "none";
  const effectiveBillDiscountValue =
    effectiveBillDiscountType !== "none"
      ? Math.max(0, Number(billDiscountValue) || 0)
      : 0;
  const effectiveExtraCharge = Math.max(0, Number(extraChargeAmount) || 0);

  const totals = useMemo(
    () =>
      cartTotals(priced, {
        billDiscount: {
          type: effectiveBillDiscountType,
          value: effectiveBillDiscountValue,
        },
        extraCharge: effectiveExtraCharge,
      }),
    [
      effectiveBillDiscountType,
      effectiveBillDiscountValue,
      effectiveExtraCharge,
      priced,
    ],
  );

  const itemCount = useMemo(
    () => cart.reduce((sum, line) => sum + line.qty, 0),
    [cart],
  );

  const invalidLine = priced.some(
    (line) =>
      line.unitPrice < 0 ||
      line.discount < 0 ||
      line.discount > round2(line.qty * line.unitPrice),
  );
  const billDiscountInvalid = totals.billDiscountInvalid;

  const singleTender = tenders.length === 1;
  const isSingleCash = singleTender && tenders[0].method === "cash";
  const payment = tenderTotals(tenders, totals.total);
  const tenderTotal = payment.paid;
  const dueTotal = payment.due;
  const tenderOverpaid = payment.overpaid;
  const needsCustomer = dueTotal > 0.001 && customer === null;

  const canSubmit =
    !pending &&
    cart.length > 0 &&
    !invalidLine &&
    !billDiscountInvalid &&
    !tenderOverpaid &&
    !needsCustomer &&
    totals.total > 0;

  const cashReceivedNum = Number(cashReceived);
  const changeDue =
    isSingleCash &&
    cashReceived.trim() !== "" &&
    Number.isFinite(cashReceivedNum) &&
    cashReceivedNum >= totals.total &&
    totals.total > 0
      ? round2(cashReceivedNum - totals.total)
      : null;

  function addProduct(product: PosProduct) {
    const price = product.price;
    if (price === null) {
      setScanError(`${product.sku} has no selling price or MRP.`);
      return;
    }
    setScanError(undefined);
    setChoices(null);
    const key = PosProductKey(product);
    const shade = distinctVariant(product);
    setScanNotice(`Added ${product.productName}${shade ? ` · ${shade}` : ""}`);

    setCart((current) => {
      const existing = current.find((line) => line.key === key);
      if (existing) {
        if (existing.qty >= existing.available) {
          setScanError(
            `Only ${existing.available} of ${product.sku} sellable.`,
          );
          setScanNotice(undefined);
          return current;
        }
        return current.map((line) =>
          line.key === key ? { ...line, qty: line.qty + 1 } : line,
        );
      }
      return [
        ...current,
        {
          key,
          variantId: product.variantId,
          batchId: product.batchId,
          batchNo: product.batchNo,
          expiryDate: product.expiryDate,
          sku: product.sku,
          productName: product.productName,
          variantName: product.variantName,
          gstRate: product.gstRate,
          catalogPrice: price,
          available: product.available,
          qty: 1,
          unitPrice: price.toFixed(2),
          discount: "",
        },
      ];
    });
  }

  function switchLineBatch(lineKey: string, target: PosProduct) {
    if (target.price === null) return;
    const targetPrice = target.price;
    const targetKey = PosProductKey(target);
    if (targetKey === lineKey) return;

    setScanError(undefined);
    let cappedMessage: string | undefined;

    setCart((current) => {
      const sourceLine = current.find((line) => line.key === lineKey);
      if (!sourceLine) return current;
      const existingTarget = current.find((line) => line.key === targetKey);
      if (existingTarget) {
        const combined = existingTarget.qty + sourceLine.qty;
        const nextQty = Math.min(target.available, combined);
        if (combined > target.available) {
          cappedMessage = `Only ${target.available} of ${target.sku}${target.batchNo ? ` (${target.batchNo})` : ""} sellable.`;
        }
        return current
          .filter((line) => line.key !== lineKey)
          .map((line) =>
            line.key === targetKey ? { ...line, qty: nextQty } : line,
          );
      }

      const nextQty = Math.min(sourceLine.qty, target.available);
      if (sourceLine.qty > target.available) {
        cappedMessage = `Quantity capped at ${target.available} for ${target.batchNo ? `Batch ${target.batchNo}` : target.sku}.`;
      }
      return current.map((line) =>
        line.key === lineKey
          ? {
              ...line,
              key: targetKey,
              batchId: target.batchId,
              batchNo: target.batchNo,
              expiryDate: target.expiryDate,
              catalogPrice: targetPrice,
              available: target.available,
              qty: nextQty,
              unitPrice: targetPrice.toFixed(2),
            }
          : line,
      );
    });

    if (cappedMessage) {
      setScanNotice(undefined);
      setScanError(cappedMessage);
    } else {
      setScanNotice(
        `Switched ${target.productName} to ${formatMoney(targetPrice)}${target.batchNo ? ` (${target.batchNo})` : ""}`,
      );
    }
  }

  function addFromSearch(raw?: string) {
    const query = (raw ?? search).trim();
    const q = query.toLowerCase();
    if (!q) return;

    const exact = products.filter(
      (product) =>
        product.sku.toLowerCase() === q ||
        product.barcodes.some((barcode) => barcode.toLowerCase() === q),
    );
    if (exact.length > 1) {
      const pricedExact = exact.filter((product) => product.price !== null);
      const distinctPrices = new Set(
        pricedExact.map((product) => product.price),
      );
      if (distinctPrices.size <= 1) {
        addProduct(pricedExact[0] ?? exact[0]);
        if (!raw) setSearch("");
        return;
      }
      setScanError(undefined);
      setChoices(exact);
      if (!raw) setSearch("");
      return;
    }
    const product = exact[0] ?? (raw ? undefined : groupedMatches[0]?.primary);
    if (!product) {
      setScanNotice(undefined);
      setScanError(`No sellable product matches “${query}”.`);
      return;
    }
    addProduct(product);
    if (!raw) setSearch("");
  }

  const scanRef = useRef(addFromSearch);
  useEffect(() => {
    scanRef.current = addFromSearch;
  });

  function stopCamera() {
    runningRef.current = false;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setScanning(false);
  }

  async function startCamera() {
    setScanError(undefined);
    const DetectorClass = (
      window as unknown as { BarcodeDetector?: DetectorConstructor }
    ).BarcodeDetector;

    if (!DetectorClass || !navigator.mediaDevices?.getUserMedia) {
      setScanError(
        "Camera scanning is not supported in this browser. Type or wedge-scan instead.",
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setScanning(true);
      runningRef.current = true;
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
      const video = videoRef.current;
      if (!video || !runningRef.current) {
        stopCamera();
        return;
      }
      video.srcObject = stream;
      await video.play();
      const detector = new DetectorClass();
      const tick = async () => {
        if (!runningRef.current) return;
        try {
          const codes = await detector.detect(video);
          const code = codes[0]?.rawValue?.trim();
          if (code) {
            const now = Date.now();
            if (
              !lastScanRef.current ||
              lastScanRef.current.code !== code ||
              now - lastScanRef.current.at >= 2000
            ) {
              lastScanRef.current = { code, at: now };
              playScanBeep();
              navigator.vibrate?.(40);
              scanRef.current(code);
            }
          }
        } catch {
          // Keep scanning across dropped frames.
        }
        requestAnimationFrame(() => void tick());
      };
      void tick();
    } catch {
      setScanError("Could not access the camera. Check browser permissions.");
      stopCamera();
    }
  }

  // Keyboard shortcuts: F2 / "/" search, F4 payment, F8 complete sale, Esc dismiss.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const inInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT";

      if (event.key === "F2" || (event.key === "/" && !inInput)) {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (event.key === "F4") {
        event.preventDefault();
        payRef.current?.focus();
      } else if (event.key === "F8") {
        event.preventDefault();
        if (canSubmit) formRef.current?.requestSubmit();
      } else if (event.key === "Escape") {
        if (choices) setChoices(null);
        else if (heldOpen) setHeldOpen(false);
        else if (search) setSearch("");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canSubmit, choices, heldOpen, search]);

  useEffect(() => {
    if (!scanNotice) return;
    const timer = window.setTimeout(() => setScanNotice(undefined), 2200);
    return () => window.clearTimeout(timer);
  }, [scanNotice]);

  function updateLine(key: string, patch: Partial<CartLine>) {
    setCart((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
  }

  function removeLine(key: string) {
    setCart((current) => current.filter((line) => line.key !== key));
  }

  function resetCart() {
    setCart([]);
    setCustomer(null);
    setSalesAssociateId("");
    setBillDiscountType("none");
    setBillDiscountValue("");
    setExtraChargeAmount("");
    setExtraChargeLabel("");
    setNotes("");
    setCashReceived("");
    setTenders([{ method: "cash", amount: "", reference: "" }]);
    setScanError(undefined);
    setScanNotice(undefined);
  }

  function clearCartWithConfirm() {
    if (cart.length === 0) return;
    if (
      window.confirm(
        `Clear ${itemCount} item${itemCount === 1 ? "" : "s"} from this bill?`,
      )
    ) {
      resetCart();
    }
  }

  function holdCurrentBill() {
    if (cart.length === 0) return;
    const nextBill: HeldBill = {
      id: `hold-${Date.now()}`,
      savedAt: new Date().toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
      }),
      label: customer?.name ?? `${itemCount} item${itemCount === 1 ? "" : "s"}`,
      cart,
      customer,
      salesAssociateId,
      billDiscountType,
      billDiscountValue,
      extraChargeAmount,
      extraChargeLabel,
      notes,
      tenders,
    };
    const next = [nextBill, ...heldBills].slice(0, 10);
    setHeldBills(next);
    saveHeldBills(locationId, next);
    resetCart();
    setScanNotice(`Held bill (${nextBill.label})`);
  }

  function resumeHeldBill(bill: HeldBill) {
    if (
      cart.length > 0 &&
      !window.confirm("Replace current items with the held bill?")
    ) {
      return;
    }
    setCart(bill.cart);
    setCustomer(bill.customer);
    setSalesAssociateId(bill.salesAssociateId ?? "");
    setBillDiscountType(bill.billDiscountType ?? "none");
    setBillDiscountValue(bill.billDiscountValue ?? "");
    setExtraChargeAmount(bill.extraChargeAmount ?? "");
    setExtraChargeLabel(bill.extraChargeLabel ?? "");
    setNotes(bill.notes);
    setTenders(bill.tenders);
    setCashReceived("");
    const remaining = heldBills.filter((item) => item.id !== bill.id);
    setHeldBills(remaining);
    saveHeldBills(locationId, remaining);
    setHeldOpen(false);
  }

  function dropHeldBill(id: string) {
    const remaining = heldBills.filter((item) => item.id !== id);
    setHeldBills(remaining);
    saveHeldBills(locationId, remaining);
  }

  function updateTender(index: number, patch: Partial<TenderRow>) {
    setTenders((current) =>
      current.map((row, position) =>
        position === index ? { ...row, ...patch } : row,
      ),
    );
  }

  function addSplit() {
    setTenders((current) =>
      current.length === 1
        ? [
            { ...current[0], amount: totals.total.toFixed(2) },
            {
              method: current[0].method === "cash" ? "upi" : "cash",
              amount: "",
              reference: "",
            },
          ]
        : [...current, { method: "cash", amount: "", reference: "" }],
    );
    setCashReceived("");
  }

  function removeTender(index: number) {
    setTenders((current) =>
      current.length <= 1
        ? current
        : current.filter((_, position) => position !== index),
    );
  }

  const linesPayload = JSON.stringify(
    priced.map((line) => ({
      variantId: line.variantId,
      ...(line.batchId ? { batchId: line.batchId } : {}),
      qty: line.qty,
      unitPrice: line.unitPrice,
      discount: line.discount,
    })),
  );
  const tenderPayload = JSON.stringify(
    tenders
      .map((tender, index) => ({
        method: tender.method,
        amount: payment.amounts[index] ?? 0,
        ...(tender.reference.trim()
          ? { reference: tender.reference.trim() }
          : {}),
      }))
      .filter((tender) => tender.amount > 0),
  );

  return (
    <form
      ref={formRef}
      action={action}
      className="flex min-h-0 flex-1 flex-col gap-3 pb-20 lg:pb-0"
    >
      <input type="hidden" name="locationId" value={locationId} />
      <input type="hidden" name="lines" value={linesPayload} />
      <input type="hidden" name="tenders" value={tenderPayload} />
      <input type="hidden" name="salesAssociateId" value={salesAssociateId} />
      <input
        type="hidden"
        name="billDiscountType"
        value={effectiveBillDiscountType}
      />
      <input
        type="hidden"
        name="billDiscountValue"
        value={effectiveBillDiscountValue}
      />
      <input
        type="hidden"
        name="extraChargeAmount"
        value={effectiveExtraCharge}
      />
      <input
        type="hidden"
        name="extraChargeLabel"
        value={extraChargeLabel.trim()}
      />

      {/* Top billbook strip: Customer · Associate · Notes */}
      <Panel>
        <div
          className={`grid grid-cols-1 gap-2.5 px-3 py-2.5 ${
            associates.length > 0
              ? "sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]"
              : "sm:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]"
          }`}
        >
          <div
            className={`min-w-0 rounded-md ${
              needsCustomer
                ? "border-warning bg-warning-soft/50 border p-1.5"
                : ""
            }`}
          >
            <span className={compactLabelClass}>
              Customer{needsCustomer ? " (required for due)" : ""}
            </span>
            <div className="mt-1">
              <CustomerPicker
                locationId={locationId}
                value={customer}
                onChange={setCustomer}
              />
            </div>
          </div>

          {associates.length > 0 ? (
            <BillField label="Sales associate" htmlFor="bill-sales-associate">
              <select
                id="bill-sales-associate"
                value={salesAssociateId}
                onChange={(event) => setSalesAssociateId(event.target.value)}
                className={selectClass}
              >
                <option value="">None / unassigned</option>
                {associates.map((associate) => (
                  <option key={associate.id} value={associate.id}>
                    {associate.name}
                  </option>
                ))}
              </select>
            </BillField>
          ) : null}

          <BillField label="Notes" htmlFor="bill-notes">
            <input
              id="bill-notes"
              name="notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={300}
              placeholder="Optional"
              autoComplete="off"
              className={inputClass}
            />
          </BillField>
        </div>
      </Panel>

      {/* Main split: Items table (left) + Payment & Adjustments (right) */}
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_370px]">
        <Panel className="flex min-h-0 flex-col">
          {/* Omni search/scan bar + Hold / Clear */}
          <div className="border-border flex flex-wrap items-center gap-2 border-b px-3 py-2">
            <div className="relative min-w-[200px] flex-1">
              <label htmlFor="bill-item-search" className="sr-only">
                Add item
              </label>
              <Search
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
                aria-hidden
              />
              <input
                ref={searchRef}
                id="bill-item-search"
                type="text"
                autoFocus
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  if (scanError) setScanError(undefined);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  addFromSearch();
                }}
                placeholder="Search or scan item name, shade or SKU… (F2)"
                autoComplete="off"
                className={`${inputClass} pr-8 pl-8`}
              />
              {search ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearch("");
                    searchRef.current?.focus();
                  }}
                  className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              ) : null}

              {needle ? (
                <div className="border-border bg-surface shadow-raised absolute top-full right-0 left-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-md border">
                  {groupedMatches.length === 0 ? (
                    <p className="text-muted-foreground px-3 py-2.5 text-[12.5px]">
                      No matching sellable item at this location.
                    </p>
                  ) : (
                    <ul className="divide-border divide-y">
                      {groupedMatches.map((group) => {
                        const product = group.primary;
                        const shade = distinctVariant(product);
                        const low = group.totalAvailable <= LOW_STOCK_THRESHOLD;
                        const expDays = daysUntil(product.expiryDate, todayIst);
                        const nearExp =
                          expDays !== null && expDays <= NEAR_EXPIRY_DAYS;

                        if (group.hasMultiplePrices) {
                          return (
                            <li
                              key={group.variantId}
                              className="hover:bg-surface-muted/60 flex flex-wrap items-center justify-between gap-2 px-3 py-2 transition-colors"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  addProduct(product);
                                  setSearch("");
                                  searchRef.current?.focus();
                                }}
                                disabled={product.price === null}
                                className="min-w-0 flex-1 text-left disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <span className="block truncate text-[12.5px] font-medium">
                                  {product.productName}
                                  {shade ? (
                                    <span className="text-muted-foreground font-normal">
                                      {" "}
                                      · {shade}
                                    </span>
                                  ) : null}
                                </span>
                                <span className="text-muted-foreground block truncate font-mono text-[11px]">
                                  {product.sku} · {group.batches.length} prices
                                  ·{" "}
                                  <span
                                    className={
                                      low
                                        ? "text-warning font-sans font-medium"
                                        : "font-sans"
                                    }
                                  >
                                    {group.totalAvailable} total avail
                                  </span>
                                </span>
                              </button>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {group.batches.map((batch, index) => (
                                  <button
                                    key={PosProductKey(batch)}
                                    type="button"
                                    disabled={batch.price === null}
                                    onClick={() => {
                                      addProduct(batch);
                                      setSearch("");
                                      searchRef.current?.focus();
                                    }}
                                    title={`${batch.batchNo ? `Batch ${batch.batchNo}` : "Batch"}${batch.expiryDate ? ` · Exp ${formatDate(batch.expiryDate)}` : ""}`}
                                    className="border-border bg-surface hover:border-accent hover:bg-accent-soft/50 inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[11.5px] font-medium tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    <span className="font-semibold">
                                      {batch.price === null
                                        ? "No price"
                                        : formatMoney(batch.price)}
                                    </span>
                                    <span className="text-muted-foreground text-[10.5px]">
                                      {index === 0 ? "Old" : "New"} ·{" "}
                                      {batch.available}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </li>
                          );
                        }

                        return (
                          <li key={group.variantId}>
                            <button
                              type="button"
                              onClick={() => {
                                addProduct(product);
                                setSearch("");
                                searchRef.current?.focus();
                              }}
                              disabled={product.price === null}
                              className="hover:bg-surface-muted flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <span className="min-w-0">
                                <span className="block truncate text-[12.5px] font-medium">
                                  {product.productName}
                                  {shade ? (
                                    <span className="text-muted-foreground font-normal">
                                      {" "}
                                      · {shade}
                                    </span>
                                  ) : null}
                                </span>
                                <span className="text-muted-foreground block truncate font-mono text-[11px]">
                                  {product.sku}
                                  {product.batchNo
                                    ? ` · Batch ${product.batchNo}`
                                    : ""}
                                  {product.expiryDate ? (
                                    <span
                                      className={
                                        nearExp
                                          ? "text-warning font-sans font-medium"
                                          : ""
                                      }
                                    >
                                      {` · Exp ${formatDate(product.expiryDate)}`}
                                    </span>
                                  ) : null}
                                </span>
                              </span>
                              <span className="shrink-0 text-right text-[12px]">
                                <span className="block font-medium tabular-nums">
                                  {product.price === null
                                    ? "No price"
                                    : formatMoney(product.price)}
                                </span>
                                <span
                                  className={`block text-[11px] tabular-nums ${
                                    low
                                      ? "text-warning font-medium"
                                      : "text-muted-foreground"
                                  }`}
                                >
                                  {group.totalAvailable} available
                                </span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => (scanning ? stopCamera() : void startCamera())}
              aria-label={scanning ? "Stop camera" : "Scan with camera"}
              title={scanning ? "Stop camera" : "Continuous camera scan"}
              className={`${secondaryButtonClass} shrink-0 px-2.5 ${
                scanning
                  ? "border-accent/50 bg-accent-soft text-accent-foreground"
                  : ""
              }`}
            >
              {scanning ? (
                <CameraOff className="size-4" aria-hidden />
              ) : (
                <Camera className="size-4" aria-hidden />
              )}
              <span className="hidden sm:inline">
                {scanning ? "Stop" : "Scan"}
              </span>
            </button>

            <div className="flex shrink-0 items-center gap-1">
              {heldBills.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setHeldOpen((v) => !v)}
                  className="border-warning/30 bg-warning-soft text-warning inline-flex h-9 items-center gap-1 rounded-md border px-2 text-[11.5px] font-medium"
                >
                  <Play className="size-3" aria-hidden />
                  Held ({heldBills.length})
                </button>
              ) : null}
              <button
                type="button"
                disabled={cart.length === 0}
                onClick={holdCurrentBill}
                title="Hold bill for later"
                className="border-border hover:bg-surface-muted inline-flex h-9 items-center gap-1 rounded-md border px-2 text-[11.5px] font-medium disabled:opacity-40"
              >
                <Pause className="size-3" aria-hidden />
                <span className="hidden sm:inline">Hold</span>
              </button>
              <button
                type="button"
                disabled={cart.length === 0}
                onClick={clearCartWithConfirm}
                title="Clear bill"
                className="text-muted-foreground hover:bg-danger-soft hover:text-danger inline-flex h-9 items-center rounded-md px-2 text-[11.5px] font-medium disabled:opacity-40"
              >
                Clear
              </button>
            </div>
          </div>

          {scanning ? (
            <div className="border-border border-b px-3 py-2">
              <video
                ref={videoRef}
                muted
                playsInline
                aria-label="Barcode camera preview"
                className="border-border aspect-video w-full max-w-xs rounded-md border bg-black"
              />
            </div>
          ) : null}

          {heldOpen && heldBills.length > 0 ? (
            <div className="border-border bg-surface-muted/60 space-y-1.5 border-b px-3 py-2.5">
              <p className="text-muted-foreground text-[10.5px] font-medium tracking-[0.06em] uppercase">
                Held bills (this browser)
              </p>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {heldBills.map((bill) => (
                  <div
                    key={bill.id}
                    className="border-border bg-surface flex items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-[12px]"
                  >
                    <button
                      type="button"
                      onClick={() => resumeHeldBill(bill)}
                      className="min-w-0 flex-1 text-left hover:underline"
                    >
                      <p className="truncate font-medium">{bill.label}</p>
                      <p className="text-muted-foreground text-[10.5px] tabular-nums">
                        {bill.cart.reduce((sum, l) => sum + l.qty, 0)} items ·{" "}
                        {bill.savedAt}
                      </p>
                    </button>
                    <button
                      type="button"
                      aria-label="Discard held bill"
                      onClick={() => dropHeldBill(bill.id)}
                      className="text-muted-foreground hover:text-danger rounded p-1"
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {choices ? (
            <div className="px-3 pt-2">
              <BatchChooser
                products={choices}
                onSelect={addProduct}
                onCancel={() => setChoices(null)}
              />
            </div>
          ) : null}

          {scanError ? (
            <p
              role="alert"
              className="text-danger border-border border-b px-3 py-1.5 text-[11.5px]"
            >
              {scanError}
            </p>
          ) : null}
          {scanNotice ? (
            <p
              aria-live="polite"
              className="text-success border-border border-b px-3 py-1.5 text-[11.5px] font-medium"
            >
              {scanNotice}
            </p>
          ) : null}

          {cart.length === 0 ? (
            <div className="flex min-h-0 flex-1 items-center justify-center px-4 py-10 text-center">
              <div>
                <p className="text-[13px] font-medium">No items yet</p>
                <p className="text-muted-foreground mt-1 text-[12px]">
                  Search item name, shade or SKU, or scan a barcode above.
                </p>
                <p className="text-muted-foreground mt-2 text-[11px]">
                  {settings?.receiptHeader
                    ? `${settings.receiptHeader} · `
                    : ""}
                  F2 Search · F4 Pay · F8 Complete
                </p>
              </div>
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full min-w-[600px] border-collapse text-[12.5px]">
                <thead className="sticky top-0 z-10">
                  <tr className="border-border border-b">
                    <th className="text-muted-foreground bg-surface-muted py-2 pl-3 text-left text-[10px] font-medium tracking-[0.08em] uppercase">
                      Item ({itemCount})
                    </th>
                    <th className="text-muted-foreground bg-surface-muted w-32 py-2 text-center text-[10px] font-medium tracking-[0.08em] uppercase">
                      Qty
                    </th>
                    <th className="text-muted-foreground bg-surface-muted w-24 py-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                      Price
                    </th>
                    <th className="text-muted-foreground bg-surface-muted w-24 py-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                      Discount
                    </th>
                    <th className="text-muted-foreground bg-surface-muted w-28 py-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                      Amount
                    </th>
                    <th className="bg-surface-muted w-9 py-2 pr-2">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {priced.map((line) => {
                    const computed = lineTotals(line);
                    const shade = distinctVariant(line);
                    const expDays = daysUntil(line.expiryDate, todayIst);
                    const nearExp =
                      expDays !== null && expDays <= NEAR_EXPIRY_DAYS;
                    const siblingBatches =
                      productsByVariant.get(line.variantId) ?? [];
                    const pricedSiblings = siblingBatches.filter(
                      (b) => b.price !== null,
                    );
                    const hasMultiplePrices =
                      new Set(pricedSiblings.map((b) => b.price)).size > 1;
                    return (
                      <tr
                        key={line.key}
                        className="border-border border-b last:border-0"
                      >
                        <td className="py-1.5 pr-2 pl-3">
                          <p className="font-medium">
                            {line.productName}
                            {shade ? (
                              <span className="text-muted-foreground font-normal">
                                {" "}
                                · {shade}
                              </span>
                            ) : null}
                          </p>
                          <p className="text-muted-foreground truncate font-mono text-[11px]">
                            {line.sku}
                            {line.batchNo ? ` · Batch ${line.batchNo}` : ""}
                            {line.expiryDate ? (
                              <span
                                className={
                                  nearExp
                                    ? "text-warning font-sans font-medium"
                                    : ""
                                }
                              >
                                {` · Exp ${formatDate(line.expiryDate)}`}
                              </span>
                            ) : null}
                            {` · GST ${line.gstRate}% · ${line.available} avail`}
                          </p>
                          {hasMultiplePrices ? (
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              {pricedSiblings.length <= 3 ? (
                                pricedSiblings.map((batch, index) => {
                                  const active =
                                    PosProductKey(batch) === line.key;
                                  return (
                                    <button
                                      key={PosProductKey(batch)}
                                      type="button"
                                      onClick={() =>
                                        switchLineBatch(line.key, batch)
                                      }
                                      aria-pressed={active}
                                      title={`${batch.batchNo ? `Batch ${batch.batchNo}` : "Batch"}${batch.expiryDate ? ` · Exp ${formatDate(batch.expiryDate)}` : ""}`}
                                      className={`rounded border px-1.5 py-0.5 text-[10.5px] font-medium tabular-nums transition-colors ${
                                        active
                                          ? "border-accent bg-accent-soft text-accent-foreground"
                                          : "border-border bg-surface text-muted-foreground hover:border-accent/60 hover:text-foreground"
                                      }`}
                                    >
                                      {index === 0 ? "Old" : "New"}{" "}
                                      {formatMoney(batch.price!)} ·{" "}
                                      {batch.available}
                                    </button>
                                  );
                                })
                              ) : (
                                <select
                                  aria-label={`Select batch price for ${line.productName}`}
                                  value={line.key}
                                  onChange={(event) => {
                                    const target = pricedSiblings.find(
                                      (b) =>
                                        PosProductKey(b) === event.target.value,
                                    );
                                    if (target)
                                      switchLineBatch(line.key, target);
                                  }}
                                  className="border-border bg-surface text-foreground rounded border px-1.5 py-0.5 text-[10.5px] tabular-nums"
                                >
                                  {pricedSiblings.map((batch, index) => (
                                    <option
                                      key={PosProductKey(batch)}
                                      value={PosProductKey(batch)}
                                    >
                                      {index === 0
                                        ? "Old"
                                        : `Batch ${index + 1}`}{" "}
                                      · {formatMoney(batch.price!)} (
                                      {batch.available} avail)
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-1.5">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              aria-label={`Decrease quantity for ${line.productName}`}
                              onClick={() =>
                                updateLine(line.key, {
                                  qty: Math.max(1, line.qty - 1),
                                })
                              }
                              className="border-border bg-surface text-foreground hover:bg-surface-muted inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors"
                            >
                              <Minus
                                className="size-3.5 shrink-0"
                                aria-hidden
                              />
                            </button>
                            <input
                              id={`bill-qty-${line.key}`}
                              aria-label={`Quantity for ${line.productName}`}
                              type="number"
                              min={1}
                              max={line.available}
                              step={1}
                              value={line.qty}
                              onChange={(event) => {
                                const next = Math.trunc(
                                  Number(event.target.value) || 1,
                                );
                                updateLine(line.key, {
                                  qty: Math.min(
                                    line.available,
                                    Math.max(1, next),
                                  ),
                                });
                              }}
                              className={`${inputClass} h-7 w-12 px-1 text-center tabular-nums`}
                            />
                            <button
                              type="button"
                              aria-label={`Increase quantity for ${line.productName}`}
                              onClick={() =>
                                updateLine(line.key, {
                                  qty: Math.min(line.available, line.qty + 1),
                                })
                              }
                              className="border-border bg-surface text-foreground hover:bg-surface-muted inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border transition-colors"
                            >
                              <Plus className="size-3.5 shrink-0" aria-hidden />
                            </button>
                          </div>
                        </td>
                        <td className="py-1.5 text-right">
                          {canOverride ? (
                            <>
                              <label
                                htmlFor={`bill-price-${line.key}`}
                                className="sr-only"
                              >
                                Unit price for {line.productName}
                              </label>
                              <input
                                id={`bill-price-${line.key}`}
                                type="number"
                                min={0}
                                step="0.01"
                                inputMode="decimal"
                                value={line.unitPrice}
                                onChange={(event) =>
                                  updateLine(line.key, {
                                    unitPrice: event.target.value,
                                  })
                                }
                                className={`${inputClass} h-7 w-22 text-right tabular-nums`}
                              />
                            </>
                          ) : (
                            <span className="tabular-nums">
                              {formatMoney(line.unitPrice)}
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 text-right">
                          <label
                            htmlFor={`bill-discount-${line.key}`}
                            className="sr-only"
                          >
                            Discount for {line.productName}
                          </label>
                          <input
                            id={`bill-discount-${line.key}`}
                            type="number"
                            min={0}
                            step="0.01"
                            inputMode="decimal"
                            value={line.discount}
                            disabled={!canDiscount}
                            onChange={(event) =>
                              updateLine(line.key, {
                                discount: event.target.value,
                              })
                            }
                            placeholder="0"
                            className={`${inputClass} h-7 w-20 text-right tabular-nums`}
                          />
                        </td>
                        <td className="py-1.5 text-right font-semibold tabular-nums">
                          {formatMoney(computed.net)}
                        </td>
                        <td className="py-1.5 pr-2 text-right">
                          <button
                            type="button"
                            onClick={() => removeLine(line.key)}
                            aria-label={`Remove ${line.productName}`}
                            className="text-muted-foreground hover:text-danger rounded p-1"
                          >
                            <Trash2 className="size-3.5" aria-hidden />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {/* Payment, adjustments & totals panel */}
        <Panel className="flex min-h-0 flex-col">
          <div className="border-border flex items-center justify-between gap-2 border-b px-3 py-2">
            <h2 className="text-[13px] font-semibold">Payment</h2>
            {singleTender ? (
              <button
                type="button"
                onClick={addSplit}
                className="text-accent text-[11.5px] font-medium hover:underline"
              >
                + Split payment
              </button>
            ) : null}
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
            {/* Bill discount & Extra charge */}
            <div className="border-border space-y-2.5 border-b pb-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className={compactLabelClass}>
                    Bill discount (prorated)
                  </span>
                  {canDiscount ? (
                    <div className="border-border bg-surface-muted inline-flex rounded border p-0.5 text-[10.5px]">
                      {(
                        [
                          { id: "none", label: "Off" },
                          { id: "amount", label: "₹" },
                          { id: "percent", label: "%" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setBillDiscountType(opt.id);
                            if (opt.id === "none") setBillDiscountValue("");
                          }}
                          className={`rounded px-2 py-0.5 font-medium ${
                            billDiscountType === opt.id
                              ? "bg-primary text-primary-foreground"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="text-muted-foreground text-[11px]">
                      Requires discount permission
                    </span>
                  )}
                </div>
                {canDiscount && billDiscountType !== "none" ? (
                  <div className="flex items-center gap-2">
                    <input
                      aria-label="Bill discount value"
                      type="number"
                      min="0"
                      max={billDiscountType === "percent" ? 100 : undefined}
                      step="0.01"
                      value={billDiscountValue}
                      onChange={(event) =>
                        setBillDiscountValue(event.target.value)
                      }
                      placeholder={
                        billDiscountType === "percent" ? "e.g. 10" : "0.00"
                      }
                      className={`${inputClass} h-8 w-28 tabular-nums ${
                        billDiscountInvalid ? "border-danger" : ""
                      }`}
                    />
                    <span
                      className={`text-[11.5px] tabular-nums ${
                        billDiscountInvalid
                          ? "text-danger"
                          : "text-muted-foreground"
                      }`}
                    >
                      {billDiscountInvalid
                        ? billDiscountType === "percent"
                          ? "Max 100%"
                          : "Exceeds subtotal"
                        : `−${formatMoney(totals.billDiscountAmount)}`}
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="space-y-1">
                <span className={compactLabelClass}>
                  Extra charge (non-GST)
                </span>
                <div className="grid grid-cols-[1fr_92px] gap-1.5">
                  <input
                    aria-label="Extra charge label"
                    type="text"
                    maxLength={80}
                    value={extraChargeLabel}
                    onChange={(event) =>
                      setExtraChargeLabel(event.target.value)
                    }
                    placeholder="Carry bag, delivery…"
                    className={`${inputClass} h-8 text-[12px]`}
                  />
                  <input
                    aria-label="Extra charge amount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={extraChargeAmount}
                    onChange={(event) =>
                      setExtraChargeAmount(event.target.value)
                    }
                    placeholder="₹ 0.00"
                    className={`${inputClass} h-8 text-right text-[12px] tabular-nums`}
                  />
                </div>
              </div>
            </div>

            {singleTender ? (
              <>
                <div
                  role="group"
                  aria-label="Payment method"
                  className="grid grid-cols-3 gap-2"
                >
                  {METHODS.map((method) => {
                    const active = tenders[0].method === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          updateTender(0, {
                            method,
                            reference:
                              method === "cash" ? "" : tenders[0].reference,
                          });
                          if (method !== "cash") setCashReceived("");
                        }}
                        className={`h-9 rounded-md border text-[12.5px] font-medium transition-colors ${
                          active
                            ? "border-accent bg-accent-soft text-accent-foreground"
                            : "border-border bg-surface hover:bg-surface-muted"
                        }`}
                      >
                        {method.toUpperCase()}
                      </button>
                    );
                  })}
                </div>

                <BillField label="Amount received" htmlFor="bill-tender-amount">
                  <input
                    ref={payRef}
                    id="bill-tender-amount"
                    type="number"
                    min={0}
                    step="0.01"
                    inputMode="decimal"
                    value={tenders[0].amount}
                    onChange={(event) =>
                      updateTender(0, { amount: event.target.value })
                    }
                    placeholder={totals.total.toFixed(2)}
                    className={`${inputClass} tabular-nums`}
                  />
                  <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-[12px]">
                    <input
                      type="checkbox"
                      checked={
                        totals.total > 0 &&
                        tenders[0].amount.trim() !== "" &&
                        Math.abs(
                          (Number(tenders[0].amount) || 0) - totals.total,
                        ) < 0.005
                      }
                      disabled={totals.total <= 0}
                      onChange={(event) =>
                        updateTender(0, {
                          amount:
                            event.target.checked && totals.total > 0
                              ? totals.total.toFixed(2)
                              : "",
                        })
                      }
                      className="border-border accent-accent size-4 rounded disabled:opacity-50"
                    />
                    <span className="font-medium">
                      Mark as fully paid
                      {totals.total > 0 ? (
                        <span className="text-muted-foreground font-normal tabular-nums">
                          {" "}
                          ({formatMoney(totals.total)})
                        </span>
                      ) : null}
                    </span>
                  </label>
                  <p className="text-muted-foreground mt-1 text-[11px]">
                    Leave blank for full total, or enter less to keep a balance
                    unpaid.
                  </p>
                </BillField>

                {tenders[0].method !== "cash" ? (
                  <BillField
                    label="Reference (optional)"
                    htmlFor="bill-tender-reference"
                  >
                    <input
                      id="bill-tender-reference"
                      value={tenders[0].reference}
                      onChange={(event) =>
                        updateTender(0, { reference: event.target.value })
                      }
                      maxLength={80}
                      placeholder="UPI / card reference"
                      className={inputClass}
                    />
                  </BillField>
                ) : null}

                {/* Cash change calculator (display helper only) */}
                {isSingleCash && totals.total > 0 && dueTotal <= 0.001 ? (
                  <div className="border-border bg-surface-muted/50 space-y-1.5 rounded-md border px-2.5 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground text-[10.5px] font-medium">
                        Change helper
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCashReceived(totals.total.toFixed(2))
                          }
                          className="border-border bg-surface hover:bg-surface-muted rounded border px-1.5 py-0.5 text-[10px] font-medium"
                        >
                          Exact
                        </button>
                        {QUICK_CASH.map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setCashReceived(String(amt))}
                            className="border-border bg-surface hover:bg-surface-muted rounded border px-1.5 py-0.5 text-[10px] font-medium tabular-nums"
                          >
                            ₹{amt}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <input
                        aria-label="Cash received"
                        type="number"
                        min="0"
                        step="1"
                        value={cashReceived}
                        onChange={(event) =>
                          setCashReceived(event.target.value)
                        }
                        placeholder="Cash given"
                        className={`${inputClass} h-7 w-28 text-[12px] tabular-nums`}
                      />
                      <p className="text-[12px] tabular-nums">
                        {changeDue !== null ? (
                          <>
                            <span className="text-muted-foreground">
                              Change:{" "}
                            </span>
                            <span className="text-success font-semibold">
                              {formatMoney(changeDue)}
                            </span>
                          </>
                        ) : (
                          <span className="text-muted-foreground text-[11px]">
                            Enter cash given
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <>
                <ul className="space-y-2">
                  {tenders.map((tender, index) => (
                    <li
                      key={index}
                      className="grid grid-cols-[76px_78px_minmax(0,1fr)_auto] items-center gap-1.5"
                    >
                      <select
                        aria-label={`Payment ${index + 1} method`}
                        value={tender.method}
                        onChange={(event) =>
                          updateTender(index, {
                            method: event.target.value as TenderRow["method"],
                          })
                        }
                        className={selectClass}
                      >
                        {METHODS.map((method) => (
                          <option key={method} value={method}>
                            {method.toUpperCase()}
                          </option>
                        ))}
                      </select>
                      <input
                        ref={index === 0 ? payRef : undefined}
                        aria-label={`Payment ${index + 1} amount`}
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        placeholder="Amount"
                        value={tender.amount}
                        onChange={(event) =>
                          updateTender(index, { amount: event.target.value })
                        }
                        className={`${inputClass} text-right tabular-nums`}
                      />
                      <input
                        aria-label={`Payment ${index + 1} reference`}
                        value={tender.reference}
                        onChange={(event) =>
                          updateTender(index, { reference: event.target.value })
                        }
                        maxLength={80}
                        placeholder="Ref"
                        className={inputClass}
                      />
                      <button
                        type="button"
                        aria-label="Remove payment"
                        onClick={() => removeTender(index)}
                        className="text-muted-foreground hover:text-danger rounded p-1"
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={addSplit}
                  className="text-accent text-[11.5px] font-medium hover:underline"
                >
                  + Add payment
                </button>
                {tenderOverpaid ? (
                  <p role="alert" className="text-danger text-[11.5px]">
                    Payments total {formatMoney(tenderTotal)} but the bill is{" "}
                    {formatMoney(totals.total)}. Reduce the payment.
                  </p>
                ) : null}
              </>
            )}
          </div>

          <div className="border-border space-y-2 border-t px-3 py-3">
            <div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] tabular-nums">
              <span>Taxable {formatMoney(totals.taxable)}</span>
              <span>GST {formatMoney(totals.gst)}</span>
              {totals.discount > 0 ? (
                <span>Disc −{formatMoney(totals.discount)}</span>
              ) : null}
            </div>
            {totals.billDiscountAmount > 0 ? (
              <div className="text-muted-foreground flex justify-between text-[11.5px] tabular-nums">
                <span>
                  Bill discount (
                  {effectiveBillDiscountType === "percent"
                    ? `${effectiveBillDiscountValue}%`
                    : "flat"}
                  )
                </span>
                <span>−{formatMoney(totals.billDiscountAmount)}</span>
              </div>
            ) : null}
            {totals.extraChargeAmount > 0 ? (
              <div className="text-muted-foreground flex justify-between text-[11.5px] tabular-nums">
                <span>
                  {extraChargeLabel.trim() || "Extra charge"} (non-GST)
                </span>
                <span>+{formatMoney(totals.extraChargeAmount)}</span>
              </div>
            ) : null}
            <div className="flex items-end justify-between gap-2 pt-0.5">
              <span className={compactLabelClass}>Total</span>
              <span className="text-[22px] leading-none font-semibold tabular-nums">
                {formatMoney(totals.total)}
              </span>
            </div>
            <div className="text-muted-foreground flex justify-between text-[11.5px] tabular-nums">
              <span>Paid</span>
              <span>{formatMoney(tenderTotal)}</span>
            </div>
            {dueTotal > 0 ? (
              <div className="text-warning flex justify-between text-[12px] font-medium tabular-nums">
                <span>Due</span>
                <span>{formatMoney(dueTotal)}</span>
              </div>
            ) : null}

            <FormError
              error={state.error}
              correlationId={state.correlationId}
            />

            <div className="space-y-2">
              <button
                type="submit"
                name="afterComplete"
                value="view"
                disabled={!canSubmit}
                className={`${primaryButtonClass} w-full`}
              >
                {pending
                  ? "Completing…"
                  : dueTotal > 0.001
                    ? `Complete sale · ${formatMoney(dueTotal)} due`
                    : `Complete sale · ${formatMoney(totals.total)}`}
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  name="afterComplete"
                  value="print"
                  disabled={!canSubmit}
                  className={`${secondaryButtonClass} flex-1 gap-1.5`}
                >
                  <Printer className="size-3.5" aria-hidden />
                  {pending ? "Saving…" : "Complete & print"}
                </button>
                <label htmlFor="pos-print-format" className="sr-only">
                  Print format
                </label>
                <select
                  id="pos-print-format"
                  name="printFormat"
                  value={printFormat}
                  onChange={(event) => {
                    const next = parsePrintFormat(event.target.value);
                    setPrintFormat(next);
                    try {
                      window.localStorage.setItem(
                        PRINT_FORMAT_STORAGE_KEY,
                        next,
                      );
                    } catch {
                      // Ignore storage failures in private browsing.
                    }
                  }}
                  className="border-border bg-surface h-9 rounded-md border px-2 text-[12px] font-medium"
                >
                  {PRINT_FORMATS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {needsCustomer ? (
              <p role="alert" className="text-danger text-[11.5px]">
                Attach a customer to keep {formatMoney(dueTotal)} unpaid.
              </p>
            ) : null}
            {invalidLine ? (
              <p role="alert" className="text-danger text-[11.5px]">
                A discount cannot exceed its line total, and prices cannot be
                negative.
              </p>
            ) : null}
            {billDiscountInvalid ? (
              <p role="alert" className="text-danger text-[11.5px]">
                {billDiscountType === "percent"
                  ? "Bill discount percentage cannot exceed 100%."
                  : "Bill discount cannot exceed the cart subtotal."}
              </p>
            ) : null}
          </div>
        </Panel>
      </div>

      {/* Mobile sticky footer */}
      <div className="bg-surface border-border shadow-raised fixed right-0 bottom-0 left-0 z-30 flex items-center justify-between gap-3 border-t px-4 py-2.5 lg:hidden">
        <div className="min-w-0">
          <p className="text-muted-foreground text-[11px] tabular-nums">
            {itemCount} item{itemCount === 1 ? "" : "s"}
            {heldBills.length > 0 ? ` · ${heldBills.length} held` : ""}
          </p>
          <p className="text-[15px] font-semibold tabular-nums">
            {formatMoney(totals.total)}
          </p>
        </div>
        <button
          type="submit"
          disabled={!canSubmit}
          className={`${primaryButtonClass} h-10 px-4`}
        >
          {pending ? "Saving…" : "Complete sale"}
        </button>
      </div>
    </form>
  );
}
