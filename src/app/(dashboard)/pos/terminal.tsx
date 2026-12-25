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
  History,
  KeyRound,
  Lock,
  Minus,
  Pause,
  Play,
  Plus,
  Printer,
  Search,
  Star,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { hapticNotification } from "@/lib/native/haptics";
import {
  cachePosProducts,
  readOfflineQueue,
  writeOfflineQueue,
  type QueuedOfflineSale,
} from "@/lib/pos/offline-queue";
import {
  DEFAULT_PRINT_FORMAT,
  PRINT_FORMATS,
  PRINT_FORMAT_STORAGE_KEY,
  parsePrintFormat,
  type PrintFormat,
} from "@/lib/pos-print";
import { createClient } from "@/lib/supabase/client";
import {
  POS_DISPLAY_BROADCAST,
  posDisplayChannelName,
  type PosDisplayState,
} from "@/lib/pos-display";
import {
  completeSaleAction,
  getCustomerHistoryAction,
  lookupCustomerByMemberCodeAction,
  syncOfflineSaleAction,
  validatePosCouponAction,
  validatePosGiftCardAction,
  verifyMcoinsPinAction,
  verifySalesAssociatePinAction,
  verifyWalletBarcodeAction,
  type FormState,
} from "@/modules/pos/actions";
import { CustomerPicker, type CustomerChoice } from "./customer-picker";
import { CustomerHistoryDrawer } from "./customer-history-drawer";
import type {
  PosCouponOption,
  PosCustomerDetail,
  PosProduct,
  PosSalesAssociateOption,
  PosSettings,
  ValidatedPosCoupon,
} from "@/modules/pos/server";
import {
  cartTotals,
  lineTotals,
  presetDiscountAmount,
  round2,
  tenderTotals,
} from "@/modules/pos/totals";
import { evaluateBestPromo, type PosPromoRule } from "@/modules/pos/promos";
import {
  hasNativeScanner,
  scanNativeBarcode,
} from "@/lib/capacitor/native-hardware";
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
const SCAN_SOUND_STORAGE_KEY = "tms:pos:scan-sound";

function playScanTone(kind: "ok" | "error") {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (kind === "ok") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } else {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
      osc.start();
      osc.stop(ctx.currentTime + 0.16);
    }
    window.setTimeout(() => {
      void ctx.close();
    }, 250);
  } catch {
    // Ignore audio context restrictions.
  }
}
const LOW_STOCK_THRESHOLD = 3;
const QUICK_CASH = [100, 500, 2000] as const;
const BASE_METHODS: TenderRow["method"][] = ["cash", "upi", "card"];
const ALL_METHODS: TenderRow["method"][] = [
  "cash",
  "upi",
  "card",
  "mwallet",
  "mcoins",
];

function tenderMethodLabel(method: TenderRow["method"]) {
  if (method === "mwallet") return "MWallet";
  if (method === "mcoins") return "MCoins";
  return method.toUpperCase();
}

type TenderRow = {
  method: "cash" | "upi" | "card" | "mwallet" | "mcoins";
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
  presetDiscountPercent?: number;
  discountEdited?: boolean;
};

function revalidateCartLines(
  lines: CartLine[],
  products: PosProduct[],
): CartLine[] {
  const byKey = new Map(products.map((p) => [PosProductKey(p), p]));
  const next: CartLine[] = [];
  for (const line of lines) {
    const product = byKey.get(line.key);
    if (!product || product.price === null || product.available <= 0) continue;
    next.push({
      ...line,
      variantId: product.variantId,
      batchId: product.batchId,
      batchNo: product.batchNo,
      expiryDate: product.expiryDate,
      sku: product.sku,
      productName: product.productName,
      variantName: product.variantName,
      gstRate: product.gstRate,
      catalogPrice: product.price,
      available: product.available,
      qty: Math.min(Math.max(1, Math.trunc(line.qty) || 1), product.available),
    });
  }
  return next;
}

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
  locationName,
  stationName,
  products,
  associates,
  promos = [],
  coupons = [],
  settings,
  canDiscount,
  canBillDiscount,
  canOverride,
  todayIst,
  nextInvoiceNo,
  initialExchange,
}: {
  locationId: string;
  locationName?: string;
  stationName?: string | null;
  products: PosProduct[];
  associates: PosSalesAssociateOption[];
  promos?: PosPromoRule[];
  coupons?: PosCouponOption[];
  settings: PosSettings | null;
  canDiscount: boolean;
  canBillDiscount?: boolean;
  canOverride: boolean;
  todayIst: string;
  nextInvoiceNo?: string | null;
  initialExchange?: {
    saleNo: string;
    customerId: string | null;
    customerName: string | null;
    customerPhone: string | null;
  } | null;
}) {
  const [state, action, pending] = useActionState(
    completeSaleAction,
    initialState,
  );

  useEffect(() => {
    if (state.error) hapticNotification("error");
    else if (state.ok) hapticNotification("success");
  }, [state]);

  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [offlineQueue, setOfflineQueue] = useState<QueuedOfflineSale[]>(() =>
    typeof window !== "undefined" ? readOfflineQueue(locationId) : [],
  );
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [offlineNotice, setOfflineNotice] = useState<string>();

  useEffect(() => {
    cachePosProducts(locationId, products);
  }, [locationId, products]);

  const syncingRef = useRef(false);

  async function syncOfflineQueue() {
    if (syncingRef.current || !navigator.onLine) return;
    const current = readOfflineQueue(locationId);
    if (current.length === 0) return;
    syncingRef.current = true;
    setSyncingQueue(true);
    const remaining: QueuedOfflineSale[] = [];
    let synced = 0;

    for (const item of current) {
      const res = await syncOfflineSaleAction({
        idempotencyKey: item.id,
        formEntries: item.formEntries,
      });
      if (res.ok) {
        synced += 1;
      } else {
        remaining.push({ ...item, lastError: res.error ?? "Sync failed" });
      }
    }

    writeOfflineQueue(locationId, remaining);
    setOfflineQueue(remaining);
    syncingRef.current = false;
    setSyncingQueue(false);
    if (synced > 0) {
      hapticNotification("success");
      setOfflineNotice(
        `Synced ${synced} offline sale${synced === 1 ? "" : "s"}.`,
      );
    }
  }

  useEffect(() => {
    function onOnline() {
      setIsOnline(true);
      if (readOfflineQueue(locationId).length > 0) {
        void syncOfflineQueue();
      }
    }
    function onOffline() {
      setIsOnline(false);
    }
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationId]);
  const formRef = useRef<HTMLFormElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const customerSearchRef = useRef<HTMLInputElement>(null);
  const payRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const runningRef = useRef(false);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);

  const [search, setSearch] = useState("");
  const [pinnedVariantIds, setPinnedVariantIds] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(`tms:pos:pinned:${locationId}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? (parsed as string[]) : [];
    } catch {
      return [];
    }
  });

  function togglePin(variantId: string) {
    setPinnedVariantIds((prev) => {
      const exists = prev.includes(variantId);
      const next = exists
        ? prev.filter((id) => id !== variantId)
        : [variantId, ...prev].slice(0, 16);
      try {
        window.localStorage.setItem(
          `tms:pos:pinned:${locationId}`,
          JSON.stringify(next),
        );
      } catch {
        // Ignore storage errors.
      }
      return next;
    });
  }

  const pinnedProducts = useMemo(() => {
    const out: PosProduct[] = [];
    for (const id of pinnedVariantIds) {
      const match = products.find((p) => p.variantId === id && p.available > 0);
      if (match) out.push(match);
    }
    return out;
  }, [pinnedVariantIds, products]);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string>();
  const [scanNotice, setScanNotice] = useState<string>();
  const [mountNowMs] = useState(() => Date.now());
  const [choices, setChoices] = useState<PosProduct[] | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customer, setCustomer] = useState<CustomerChoice | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | undefined>();
  const [customerHistory, setCustomerHistory] =
    useState<PosCustomerDetail | null>(null);
  const [walletCodeInput, setWalletCodeInput] = useState("");
  const [walletVerifying, setWalletVerifying] = useState(false);
  const [walletVerifyError, setWalletVerifyError] = useState<string>();
  const [verifiedWalletToken, setVerifiedWalletToken] = useState<{
    tokenId: string;
    code: string;
    expiresAt: string;
    walletBalance: number;
  } | null>(null);
  const [mcoinsPinInput, setMcoinsPinInput] = useState("");
  const [mcoinsVerifying, setMcoinsVerifying] = useState(false);
  const [mcoinsVerifyError, setMcoinsVerifyError] = useState<string>();
  const [verifiedMcoins, setVerifiedMcoins] = useState<{
    verificationId: string;
    expiresAt: string;
    coinBalance: number;
  } | null>(null);
  const [mwalletUseAmount, setMwalletUseAmount] = useState("");
  const [giftCardInput, setGiftCardInput] = useState("");
  const [giftCardPending, setGiftCardPending] = useState(false);
  const [giftCardError, setGiftCardError] = useState<string | undefined>();
  const [appliedGiftCard, setAppliedGiftCard] = useState<{
    id: string;
    code: string;
    balance: number;
    issuedToName: string | null;
  } | null>(null);
  const [giftCardUseAmount, setGiftCardUseAmount] = useState("");
  const [mcoinsUseAmount, setMcoinsUseAmount] = useState("");
  const historyReqRef = useRef(0);

  function handleCustomerChange(
    next: CustomerChoice | null,
    preserveWalletToken = false,
  ) {
    setCustomer(next);
    if (!preserveWalletToken) {
      setVerifiedWalletToken(null);
      setWalletCodeInput("");
      setWalletVerifyError(undefined);
    }
    setVerifiedMcoins(null);
    setMcoinsPinInput("");
    setMcoinsVerifyError(undefined);
    setMwalletUseAmount("");
    setMcoinsUseAmount("");
    setTenders((current) =>
      current.map((t) =>
        t.method === "mwallet" || t.method === "mcoins"
          ? { ...t, method: "cash" }
          : t,
      ),
    );
    const reqId = ++historyReqRef.current;
    if (next?.kind !== "existing") {
      setCustomerHistory(null);
      setHistoryError(undefined);
      setHistoryLoading(false);
      setHistoryOpen(false);
      return;
    }
    setHistoryLoading(true);
    setHistoryError(undefined);
    void getCustomerHistoryAction(next.id).then((res) => {
      if (historyReqRef.current !== reqId) return;
      setHistoryLoading(false);
      if (res.ok && res.customer) {
        setCustomerHistory(res.customer);
      } else {
        setCustomerHistory(null);
        setHistoryError(res.error ?? "Could not load history.");
      }
    });
  }
  const [salesAssociateId, setSalesAssociateId] = useState("");
  const [pinSwitchOpen, setPinSwitchOpen] = useState(false);
  const [staffPin, setStaffPin] = useState("");
  const [pinPending, setPinPending] = useState(false);
  const [pinError, setPinError] = useState<string | undefined>();
  const [pinNotice, setPinNotice] = useState<string | undefined>();
  const [billDiscountType, setBillDiscountType] = useState<
    "none" | "amount" | "percent"
  >("none");
  const [billDiscountValue, setBillDiscountValue] = useState("");
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<ValidatedPosCoupon | null>(
    null,
  );
  const [couponError, setCouponError] = useState<string | undefined>();
  const [couponPending, setCouponPending] = useState(false);
  const [extraChargeAmount, setExtraChargeAmount] = useState("");
  const [extraChargeLabel, setExtraChargeLabel] = useState("");
  const [roundUpTotal, setRoundUpTotal] = useState(false);
  const [notes, setNotes] = useState(
    initialExchange ? `Exchange for ${initialExchange.saleNo}` : "",
  );
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [cashReceived, setCashReceived] = useState("");
  const [tenders, setTenders] = useState<TenderRow[]>([
    { method: "cash", amount: "", reference: "" },
  ]);
  const [heldBills, setHeldBills] = useState<HeldBill[]>([]);
  const [heldOpen, setHeldOpen] = useState(false);
  const [printFormat, setPrintFormat] =
    useState<PrintFormat>(DEFAULT_PRINT_FORMAT);
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Hydrate location-scoped held bills, active draft, exchange context, and print preference safely after mount.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setHeldBills(
        loadHeldBills(locationId)
          .map((bill) => ({
            ...bill,
            cart: revalidateCartLines(bill.cart, products),
          }))
          .filter((bill) => bill.cart.length > 0),
      );
      try {
        const saved = window.localStorage.getItem(PRINT_FORMAT_STORAGE_KEY);
        if (saved) setPrintFormat(parsePrintFormat(saved));
        const savedSound = window.localStorage.getItem(SCAN_SOUND_STORAGE_KEY);
        if (savedSound === "0") setSoundEnabled(false);

        if (initialExchange?.customerId && initialExchange.customerName) {
          handleCustomerChange({
            kind: "existing",
            id: initialExchange.customerId,
            name: initialExchange.customerName,
            phone: initialExchange.customerPhone ?? null,
            gstin: null,
            source: "pos",
            memberCode: null,
          });
        } else if (!initialExchange) {
          const rawDraft = window.localStorage.getItem(
            `tms:pos:active-draft:${locationId}`,
          );
          if (rawDraft) {
            const parsed = JSON.parse(rawDraft) as {
              cart?: CartLine[];
              notes?: string;
              salesAssociateId?: string;
              billDiscountType?: "none" | "amount" | "percent";
              billDiscountValue?: string;
              extraChargeAmount?: string;
              extraChargeLabel?: string;
            };
            const validCart = Array.isArray(parsed.cart)
              ? revalidateCartLines(parsed.cart, products)
              : [];
            if (validCart.length > 0) {
              setCart(validCart);
              if (parsed.notes) setNotes(parsed.notes);
              if (parsed.salesAssociateId)
                setSalesAssociateId(parsed.salesAssociateId);
              if (parsed.billDiscountType)
                setBillDiscountType(parsed.billDiscountType);
              if (parsed.billDiscountValue)
                setBillDiscountValue(parsed.billDiscountValue);
              if (parsed.extraChargeAmount)
                setExtraChargeAmount(parsed.extraChargeAmount);
              if (parsed.extraChargeLabel)
                setExtraChargeLabel(parsed.extraChargeLabel);
            } else {
              window.localStorage.removeItem(
                `tms:pos:active-draft:${locationId}`,
              );
            }
          }
        }
      } catch {
        // Ignore storage failures in private browsing.
      }
      setDraftHydrated(true);
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationId]);

  useEffect(() => {
    if (!draftHydrated) return;
    try {
      const key = `tms:pos:active-draft:${locationId}`;
      if (cart.length === 0) {
        window.localStorage.removeItem(key);
      } else {
        window.localStorage.setItem(
          key,
          JSON.stringify({
            cart,
            notes,
            salesAssociateId,
            billDiscountType,
            billDiscountValue,
            extraChargeAmount,
            extraChargeLabel,
          }),
        );
      }
    } catch {
      // Ignore storage quota errors.
    }
  }, [
    draftHydrated,
    locationId,
    cart,
    notes,
    salesAssociateId,
    billDiscountType,
    billDiscountValue,
    extraChargeAmount,
    extraChargeLabel,
  ]);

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
      cart.map((line) => {
        const unitPrice = Number(line.unitPrice) || 0;
        const presetPercent = line.presetDiscountPercent ?? 0;
        const edited = line.discountEdited ?? true;
        const autoDiscount = presetDiscountAmount(
          line.qty,
          unitPrice,
          presetPercent,
        );
        const discount =
          !canDiscount || !edited ? autoDiscount : Number(line.discount) || 0;
        const discountInput = !canDiscount
          ? autoDiscount > 0
            ? autoDiscount.toFixed(2)
            : "0"
          : edited
            ? line.discount
            : autoDiscount > 0
              ? autoDiscount.toFixed(2)
              : line.discount;
        return {
          ...line,
          qty: line.qty,
          unitPrice,
          discount,
          discountInput,
        };
      }),
    [canDiscount, cart],
  );

  const baseSubtotal = useMemo(
    () =>
      cartTotals(priced, {
        billDiscount: { type: "none", value: 0 },
        extraCharge: 0,
      }).total,
    [priced],
  );

  const couponDiscountAmount = useMemo(() => {
    if (!appliedCoupon) return 0;
    const raw =
      appliedCoupon.discountType === "percent"
        ? round2((baseSubtotal * appliedCoupon.discountValue) / 100)
        : appliedCoupon.discountValue;
    const capped =
      appliedCoupon.maxDiscountAmount != null
        ? Math.min(raw, appliedCoupon.maxDiscountAmount)
        : raw;
    return Math.min(baseSubtotal, capped);
  }, [appliedCoupon, baseSubtotal]);

  const bestPromo = useMemo(() => {
    if (promos.length === 0 || priced.length === 0) return null;
    const byVariant = new Map<string, PosProduct>();
    for (const p of products) {
      if (!byVariant.has(p.variantId)) byVariant.set(p.variantId, p);
    }
    return evaluateBestPromo(
      promos,
      priced.map((l) => {
        const meta = byVariant.get(l.variantId);
        return {
          qty: l.qty,
          unitPrice: l.unitPrice,
          discount: l.discount,
          brandName: meta?.brandName,
          categoryName: meta?.categoryName,
        };
      }),
    );
  }, [priced, products, promos]);

  const allowBillDiscount = canBillDiscount ?? canDiscount;
  const manualDiscountActive = allowBillDiscount && billDiscountType !== "none";
  const appliedPromo =
    !appliedCoupon && !manualDiscountActive ? bestPromo : null;

  const effectiveBillDiscountType = appliedCoupon
    ? "amount"
    : manualDiscountActive
      ? billDiscountType
      : appliedPromo
        ? "amount"
        : "none";
  const effectiveBillDiscountValue = appliedCoupon
    ? couponDiscountAmount
    : manualDiscountActive
      ? Math.max(0, Number(billDiscountValue) || 0)
      : appliedPromo
        ? appliedPromo.discountAmount
        : 0;
  const manualExtraCharge = Math.max(0, Number(extraChargeAmount) || 0);

  const totalsBeforeRoundUp = useMemo(
    () =>
      cartTotals(priced, {
        billDiscount: {
          type: effectiveBillDiscountType,
          value: effectiveBillDiscountValue,
        },
        extraCharge: manualExtraCharge,
      }),
    [
      effectiveBillDiscountType,
      effectiveBillDiscountValue,
      manualExtraCharge,
      priced,
    ],
  );

  const decimalPart = round2(
    totalsBeforeRoundUp.total - Math.floor(totalsBeforeRoundUp.total),
  );
  const canRoundUp = decimalPart > 0.001;
  const roundUpDelta =
    roundUpTotal && canRoundUp
      ? round2(Math.ceil(totalsBeforeRoundUp.total) - totalsBeforeRoundUp.total)
      : 0;
  const effectiveExtraCharge = round2(manualExtraCharge + roundUpDelta);
  const effectiveExtraLabel =
    roundUpDelta > 0
      ? extraChargeLabel.trim()
        ? `${extraChargeLabel.trim()} + Round up`
        : "Round up"
      : extraChargeLabel.trim();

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

  const mwalletUseNum = round2(Math.max(0, Number(mwalletUseAmount) || 0));
  const giftCardUseNum = round2(Math.max(0, Number(giftCardUseAmount) || 0));
  const mcoinsUseNum = Math.max(0, Number(mcoinsUseAmount) || 0);

  const displayChannelRef = useRef<ReturnType<
    ReturnType<typeof createClient>["channel"]
  > | null>(null);
  const displayBcRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel(posDisplayChannelName(locationId));
    channel.subscribe();
    displayChannelRef.current = channel;

    const bc =
      typeof BroadcastChannel !== "undefined"
        ? new BroadcastChannel(POS_DISPLAY_BROADCAST)
        : null;
    displayBcRef.current = bc;

    return () => {
      bc?.close();
      displayBcRef.current = null;
      displayChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [locationId]);

  useEffect(() => {
    const payableTotal = round2(
      Math.max(0, totals.total - mwalletUseNum - mcoinsUseNum),
    );
    const isSingleUpi = tenders.length === 1 && tenders[0].method === "upi";
    const isSplit = tenders.length > 1;
    const showUpiQr = (isSingleUpi || isSplit) && payableTotal > 0;

    const methodLabels: Record<string, string> = {
      cash: "Cash",
      upi: "UPI",
      card: "Card",
      mwallet: "MWallet",
      mcoins: "MCoins",
    };

    const paymentParts: { method: string; amount: number }[] = [];
    if (mwalletUseNum > 0) {
      paymentParts.push({ method: "MWallet", amount: mwalletUseNum });
    }
    if (mcoinsUseNum > 0) {
      paymentParts.push({ method: "MCoins", amount: mcoinsUseNum });
    }
    if (payableTotal > 0) {
      if (tenders.length === 1) {
        paymentParts.push({
          method:
            methodLabels[tenders[0].method] ?? tenders[0].method.toUpperCase(),
          amount: payableTotal,
        });
      } else {
        for (const t of tenders) {
          paymentParts.push({
            method: methodLabels[t.method] ?? t.method.toUpperCase(),
            amount: round2(Math.max(0, Number(t.amount) || 0)),
          });
        }
      }
    }

    const loyaltyOnly =
      payableTotal === 0 && (mwalletUseNum > 0 || mcoinsUseNum > 0);
    const paymentModeLabel = loyaltyOnly
      ? paymentParts.map((p) => p.method).join(" + ")
      : paymentParts.length > 1
        ? "Split payment"
        : (paymentParts[0]?.method ??
          methodLabels[tenders[0].method] ??
          tenders[0].method.toUpperCase());
    const splitBreakdown = paymentParts.length > 1 ? paymentParts : undefined;

    let upiAmount = payableTotal;
    if (isSplit) {
      const upiRows = tenders.filter((t) => t.method === "upi");
      const upiEntered = round2(
        upiRows.reduce((s, t) => s + Math.max(0, Number(t.amount) || 0), 0),
      );
      if (upiEntered > 0) {
        upiAmount = upiEntered;
      } else {
        const nonUpiEntered = round2(
          tenders
            .filter((t) => t.method !== "upi")
            .reduce((s, t) => s + Math.max(0, Number(t.amount) || 0), 0),
        );
        const rem = round2(Math.max(0, payableTotal - nonUpiEntered));
        upiAmount = rem > 0 ? rem : payableTotal;
      }
    }

    const isMember =
      customer?.kind === "existing" &&
      (customer.source === "online" ||
        Boolean(verifiedWalletToken) ||
        Boolean(verifiedMcoins));
    const eligibleCashLike = Math.max(
      0,
      totals.total - mwalletUseNum - mcoinsUseNum - giftCardUseNum,
    );
    const earnedCoins = isMember ? Math.floor(eligibleCashLike / 100) : 0;

    const payload: PosDisplayState = {
      locationId,
      locationName: locationName ?? settings?.receiptHeader ?? "Store",
      stationName: stationName ?? null,
      customerName: customer?.name ?? null,
      status: priced.length === 0 ? "idle" : "cart",
      items: priced.map((l) => {
        const lt = lineTotals(l);
        return {
          name: l.productName,
          sku: l.sku,
          qty: l.qty,
          unitPrice: l.unitPrice,
          lineTotal: lt.gross,
        };
      }),
      subtotal: baseSubtotal,
      discountTotal: totals.discount,
      extraCharge: effectiveExtraCharge,
      walletUsed: mwalletUseNum,
      coinsUsed: mcoinsUseNum,
      verifiedWalletBalance: verifiedWalletToken
        ? verifiedWalletToken.walletBalance
        : null,
      verifiedCoinsBalance: verifiedMcoins ? verifiedMcoins.coinBalance : null,
      couponCode: appliedCoupon?.code ?? null,
      promoName: appliedPromo?.promoName ?? null,
      isMember,
      earnedCoins,
      grandTotal: totals.total,
      payableTotal,
      paymentModeLabel,
      splitBreakdown,
      showUpiQr,
      upiAmount,
      invoiceNo: nextInvoiceNo ?? null,
      upiId: settings?.upiId ?? null,
      upiPayeeName: settings?.upiPayeeName ?? null,
      updatedAt: Date.now(),
    };

    displayBcRef.current?.postMessage(payload);
    void displayChannelRef.current?.send({
      type: "broadcast",
      event: "state",
      payload,
    });
  }, [
    locationId,
    locationName,
    stationName,
    priced,
    baseSubtotal,
    totals,
    effectiveExtraCharge,
    mwalletUseNum,
    mcoinsUseNum,
    verifiedWalletToken,
    verifiedMcoins,
    appliedCoupon?.code,
    appliedPromo?.promoName,
    giftCardUseNum,
    tenders,
    customer,
    nextInvoiceNo,
    settings?.receiptHeader,
    settings?.upiId,
    settings?.upiPayeeName,
  ]);
  const mwalletInvalid =
    mwalletUseNum > 0 &&
    (!verifiedWalletToken ||
      mwalletUseNum > verifiedWalletToken.walletBalance + 0.001);
  const mcoinsInvalid =
    mcoinsUseNum > 0 &&
    (!verifiedMcoins ||
      !Number.isInteger(mcoinsUseNum) ||
      mcoinsUseNum > verifiedMcoins.coinBalance);
  const giftCardInvalid =
    giftCardUseNum > 0 &&
    (!appliedGiftCard || giftCardUseNum > appliedGiftCard.balance + 0.001);
  const loyaltyUsedTotal = round2(
    mwalletUseNum + mcoinsUseNum + giftCardUseNum,
  );
  const loyaltyExceedsTotal = loyaltyUsedTotal - totals.total > 0.001;
  const remainingAfterLoyalty = round2(
    Math.max(0, totals.total - loyaltyUsedTotal),
  );

  const singleTender = tenders.length === 1;
  const isSingleCash = singleTender && tenders[0].method === "cash";
  const payment = tenderTotals(tenders, remainingAfterLoyalty);
  const tenderTotal = round2(loyaltyUsedTotal + payment.paid);
  const dueTotal = round2(Math.max(0, totals.total - tenderTotal));
  const estimatedEarnedCoins =
    customer?.kind === "existing" &&
    (customer.source === "online" ||
      Boolean(verifiedWalletToken) ||
      Boolean(verifiedMcoins))
      ? Math.floor(Math.max(0, payment.paid) / 100)
      : 0;
  const tenderOverpaid = payment.overpaid || loyaltyExceedsTotal;
  const needsCustomer = dueTotal > 0.001 && customer === null;
  const usesMwallet =
    mwalletUseNum > 0 ||
    tenders.some(
      (t, index) => t.method === "mwallet" && (payment.amounts[index] ?? 0) > 0,
    );
  const usesMcoins =
    mcoinsUseNum > 0 ||
    tenders.some(
      (t, index) => t.method === "mcoins" && (payment.amounts[index] ?? 0) > 0,
    );
  const missingWalletVerify = usesMwallet && !verifiedWalletToken;
  const missingMcoinsVerify = usesMcoins && !verifiedMcoins;

  const canSubmit =
    !pending &&
    cart.length > 0 &&
    !invalidLine &&
    !billDiscountInvalid &&
    !mwalletInvalid &&
    !mcoinsInvalid &&
    !giftCardInvalid &&
    !tenderOverpaid &&
    !needsCustomer &&
    !missingWalletVerify &&
    !missingMcoinsVerify &&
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
      if (soundEnabled) playScanTone("error");
      return;
    }
    setScanError(undefined);
    setChoices(null);
    const key = PosProductKey(product);
    const shade = distinctVariant(product);
    setScanNotice(`Added ${product.productName}${shade ? ` · ${shade}` : ""}`);
    if (soundEnabled) playScanTone("ok");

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
          presetDiscountPercent: product.presetDiscountPercent,
          discountEdited: false,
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
              presetDiscountPercent: target.presetDiscountPercent,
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

  async function handleVerifyWalletBarcode(rawCode?: string) {
    const clean = (rawCode ?? walletCodeInput).trim().toUpperCase();
    if (!clean || walletVerifying) return;
    setWalletVerifying(true);
    setWalletVerifyError(undefined);
    const res = await verifyWalletBarcodeAction(clean);
    setWalletVerifying(false);
    if (
      !res.ok ||
      !res.customer ||
      !res.tokenId ||
      !res.code ||
      !res.expiresAt
    ) {
      const msg = res.error ?? "Invalid or expired wallet barcode.";
      setWalletVerifyError(msg);
      setScanError(msg);
      if (soundEnabled) playScanTone("error");
      return;
    }
    setVerifiedWalletToken({
      tokenId: res.tokenId,
      code: res.code,
      expiresAt: res.expiresAt,
      walletBalance: Number(res.walletBalance ?? 0),
    });
    setWalletCodeInput(res.code);
    handleCustomerChange(
      {
        kind: "existing",
        id: res.customer.id,
        name: res.customer.name,
        phone: res.customer.phone,
        memberCode: res.customer.memberCode,
        gstin: res.customer.gstin,
        source: res.customer.source,
      },
      true,
    );
    setScanError(undefined);
    setScanNotice(
      `MWallet verified for ${res.customer.name} (₹${Number(res.walletBalance ?? 0).toFixed(2)})`,
    );
    if (soundEnabled) playScanTone("ok");
  }

  async function handleVerifyMcoinsPin() {
    if (customer?.kind !== "existing" || mcoinsVerifying) return;
    const cleanPin = mcoinsPinInput.trim();
    if (!/^[0-9]{4}$/.test(cleanPin)) {
      setMcoinsVerifyError("Enter the 4-digit MCoins PIN.");
      return;
    }
    setMcoinsVerifying(true);
    setMcoinsVerifyError(undefined);
    const res = await verifyMcoinsPinAction({
      customerId: customer.id,
      pin: cleanPin,
    });
    setMcoinsVerifying(false);
    if (!res.ok || !res.verificationId || !res.expiresAt) {
      setMcoinsVerifyError(res.error ?? "Invalid MCoins PIN.");
      return;
    }
    setVerifiedMcoins({
      verificationId: res.verificationId,
      expiresAt: res.expiresAt,
      coinBalance: Number(res.coinBalance ?? 0),
    });
    setMcoinsPinInput("");
  }

  async function handleLookupMemberCode(rawCode: string) {
    const clean = rawCode.trim().toUpperCase();
    if (!clean) return;
    const res = await lookupCustomerByMemberCodeAction(clean);
    if (!res.ok || !res.customer) {
      setScanNotice(undefined);
      setScanError(res.error ?? `Member ID ${clean} not found.`);
      if (soundEnabled) playScanTone("error");
      return;
    }
    handleCustomerChange({
      kind: "existing",
      id: res.customer.id,
      name: res.customer.name,
      phone: res.customer.phone,
      memberCode: res.customer.memberCode,
      gstin: res.customer.gstin,
      source: res.customer.source,
    });
    setScanError(undefined);
    setScanNotice(
      `Selected ${res.customer.name}${res.customer.memberCode ? ` (${res.customer.memberCode})` : ""}`,
    );
    if (soundEnabled) playScanTone("ok");
  }

  async function handleSwitchAssociateByPin() {
    const cleanPin = staffPin.trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      setPinError("Enter a 4-digit PIN.");
      return;
    }
    setPinPending(true);
    setPinError(undefined);
    setPinNotice(undefined);
    try {
      const res = await verifySalesAssociatePinAction({
        locationId,
        pin: cleanPin,
      });
      if ("error" in res && res.error) {
        setPinError(res.error);
        return;
      }
      if ("associate" in res && res.associate) {
        setSalesAssociateId(res.associate.id);
        setStaffPin("");
        setPinSwitchOpen(false);
        setPinNotice(`Active: ${res.associate.name}`);
        playScanBeep();
      }
    } finally {
      setPinPending(false);
    }
  }

  function addFromSearch(raw?: string) {
    const query = (raw ?? search).trim();
    const matchedBadge = associates.find(
      (a) => a.badgeCode && a.badgeCode.toUpperCase() === query.toUpperCase(),
    );
    if (matchedBadge) {
      setSalesAssociateId(matchedBadge.id);
      setPinError(undefined);
      setPinNotice(`Active: ${matchedBadge.name} (${matchedBadge.badgeCode})`);
      playScanBeep();
      if (!raw) setSearch("");
      return;
    }
    if (/^MW-[A-Z0-9-]+$/i.test(query)) {
      if (!raw) setSearch("");
      void handleVerifyWalletBarcode(query);
      return;
    }
    if (/^TMS-[0-9]{4,}$/i.test(query)) {
      if (!raw) setSearch("");
      void handleLookupMemberCode(query);
      return;
    }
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
      if (soundEnabled) playScanTone("error");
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
    if (hasNativeScanner()) {
      try {
        const code = await scanNativeBarcode();
        playScanBeep();
        navigator.vibrate?.(40);
        scanRef.current(code);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Scan failed.";
        if (!/cancel/i.test(msg)) setScanError(msg);
      }
      return;
    }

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

  // Avoid opening the soft keyboard as soon as the mobile POS loads.
  useEffect(() => {
    if (window.matchMedia("(min-width: 640px)").matches) {
      searchRef.current?.focus();
    }
  }, []);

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
      } else if (event.key === "F3") {
        event.preventDefault();
        customerSearchRef.current?.focus();
        customerSearchRef.current?.select();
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
    setCouponInput("");
    setAppliedCoupon(null);
    setCouponError(undefined);
    setExtraChargeAmount("");
    setExtraChargeLabel("");
    setNotes("");
    setCashReceived("");
    setTenders([{ method: "cash", amount: "", reference: "" }]);
    setScanError(undefined);
    setScanNotice(undefined);
    try {
      window.localStorage.removeItem(`tms:pos:active-draft:${locationId}`);
    } catch {
      // Ignore storage errors.
    }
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
      id: `hold-${crypto.randomUUID()}`,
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
      ...(canDiscount ? { discount: line.discount } : {}),
    })),
  );
  const tenderPayload = JSON.stringify([
    ...tenders
      .map((tender, index) => ({
        method: tender.method,
        amount: payment.amounts[index] ?? 0,
        ...(tender.reference.trim()
          ? { reference: tender.reference.trim() }
          : {}),
      }))
      .filter((tender) => tender.amount > 0),
    ...(mwalletUseNum > 0
      ? [{ method: "mwallet", amount: mwalletUseNum }]
      : []),
    ...(mcoinsUseNum > 0 ? [{ method: "mcoins", amount: mcoinsUseNum }] : []),
    ...(giftCardUseNum > 0 && appliedGiftCard
      ? [
          {
            method: "gift_card",
            amount: giftCardUseNum,
            reference: appliedGiftCard.code,
          },
        ]
      : []),
  ]);

  function handleFormSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (isOnline) return;
    event.preventDefault();
    if (
      verifiedWalletToken ||
      verifiedMcoins ||
      appliedGiftCard ||
      appliedCoupon
    ) {
      hapticNotification("error");
      setOfflineNotice(
        "M-Wallet, M-Coins, Gift Cards, and Coupons require internet. Use Cash or UPI while offline.",
      );
      return;
    }

    const fd = new FormData(event.currentTarget);
    const formEntries: Record<string, string> = {};
    for (const [k, v] of fd.entries()) {
      if (typeof v === "string") formEntries[k] = v;
    }

    const nextItem: QueuedOfflineSale = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      locationId,
      total: totals.total,
      itemCount,
      formEntries,
    };
    const nextQueue = [...readOfflineQueue(locationId), nextItem];
    writeOfflineQueue(locationId, nextQueue);
    setOfflineQueue(nextQueue);
    setCart([]);
    hapticNotification("success");
    setOfflineNotice(
      `Saved offline (${nextQueue.length} queued). Will auto-sync when online.`,
    );
  }

  return (
    <form
      ref={formRef}
      action={action}
      onSubmit={handleFormSubmit}
      className="flex min-h-0 flex-1 flex-col gap-3 pb-20 lg:pb-0"
    >
      {!isOnline || offlineQueue.length > 0 || offlineNotice ? (
        <div
          role="status"
          className="border-warning/30 bg-warning-soft text-warning flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[12px]"
        >
          <span>
            {!isOnline
              ? "Offline mode — Cash & UPI sales will queue locally and sync when reconnected."
              : offlineNotice ||
                `${offlineQueue.length} offline sale${offlineQueue.length === 1 ? "" : "s"} queued.`}
            {offlineQueue.length > 0 ? ` (${offlineQueue.length} pending)` : ""}
          </span>
          {isOnline && offlineQueue.length > 0 ? (
            <button
              type="button"
              disabled={syncingQueue}
              onClick={() => void syncOfflineQueue()}
              className="border-warning/40 bg-surface text-foreground rounded border px-2.5 py-0.5 text-[11.5px] font-medium"
            >
              {syncingQueue ? "Syncing…" : "Sync now"}
            </button>
          ) : null}
        </div>
      ) : null}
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
        value={effectiveExtraLabel}
      />
      <input
        type="hidden"
        name="couponCode"
        value={appliedCoupon?.code ?? ""}
      />
      <input type="hidden" name="promoId" value={appliedPromo?.promoId ?? ""} />
      <input
        type="hidden"
        name="promoName"
        value={appliedPromo?.promoName ?? ""}
      />
      <input
        type="hidden"
        name="walletTokenId"
        value={verifiedWalletToken?.tokenId ?? ""}
      />
      <input
        type="hidden"
        name="mcoinsVerificationId"
        value={verifiedMcoins?.verificationId ?? ""}
      />
      <input
        type="hidden"
        name="giftCardId"
        value={giftCardUseNum > 0 && appliedGiftCard ? appliedGiftCard.id : ""}
      />

      {/* Top billbook strip: Customer (full row) + Associate · Notes */}
      <Panel className="divide-border divide-y overflow-visible">
        <div
          className={`px-3 py-2.5 ${needsCustomer ? "bg-warning-soft/40" : ""}`}
        >
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className={compactLabelClass}>
              Customer{needsCustomer ? " (required for due)" : ""}
            </span>
            {customerHistory && customerHistory.readyPickupOrders.length > 0 ? (
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="border-info/30 bg-info-soft text-info rounded border px-2 py-0.5 text-[11px] font-semibold hover:underline"
              >
                {customerHistory.readyPickupOrders.length} online pickup order
                {customerHistory.readyPickupOrders.length === 1 ? "" : "s"}{" "}
                ready · View
              </button>
            ) : null}
          </div>
          <CustomerPicker
            locationId={locationId}
            value={customer}
            onChange={handleCustomerChange}
            inputRef={customerSearchRef}
            onScanWalletBarcode={(code) => void handleVerifyWalletBarcode(code)}
            extraActions={
              customer?.kind === "existing" ? (
                <>
                  {verifiedWalletToken ? (
                    <span className="border-border bg-surface rounded border px-2 py-1 text-[11px] font-medium tabular-nums">
                      MWallet: {formatMoney(verifiedWalletToken.walletBalance)}
                    </span>
                  ) : null}
                  {verifiedMcoins ? (
                    <span className="border-border bg-surface rounded border px-2 py-1 text-[11px] font-medium tabular-nums">
                      MCoins:{" "}
                      {verifiedMcoins.coinBalance.toLocaleString("en-IN")}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setHistoryOpen(true)}
                    title="View store & online purchase history"
                    className="border-border bg-surface hover:bg-surface-muted flex h-11 shrink-0 items-center gap-1 rounded-md border px-3 text-[12px] font-medium transition-colors sm:h-8 sm:px-2.5 sm:text-[11.5px]"
                  >
                    <History className="size-3.5" aria-hidden />
                    <span>History</span>
                  </button>
                </>
              ) : null
            }
          />
        </div>

        <div
          className={`grid grid-cols-1 gap-2.5 px-3 py-2 ${
            associates.length > 0 ? "sm:grid-cols-2" : ""
          }`}
        >
          {associates.length > 0 ? (
            <BillField label="Sales associate" htmlFor="bill-sales-associate">
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <select
                    id="bill-sales-associate"
                    value={salesAssociateId}
                    onChange={(event) => {
                      setSalesAssociateId(event.target.value);
                      setPinNotice(undefined);
                      setPinError(undefined);
                    }}
                    className={`${selectClass} h-11 flex-1 sm:h-9`}
                  >
                    <option value="">None / unassigned</option>
                    {associates.map((associate) => (
                      <option key={associate.id} value={associate.id}>
                        {associate.name}
                        {associate.badgeCode ? ` (${associate.badgeCode})` : ""}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      setPinSwitchOpen((open) => !open);
                      setPinError(undefined);
                    }}
                    title="Switch staff using 4-digit Quick PIN"
                    className="border-border bg-surface hover:bg-surface-muted inline-flex h-11 shrink-0 items-center gap-1 rounded-md border px-3 text-[12px] font-medium transition-colors sm:h-9 sm:px-2.5 sm:text-[11.5px]"
                  >
                    <KeyRound className="size-3.5" aria-hidden />
                    <span>PIN</span>
                  </button>
                </div>
                {pinSwitchOpen ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={staffPin}
                      onChange={(e) => {
                        setStaffPin(
                          e.target.value.replace(/\D/g, "").slice(0, 4),
                        );
                        setPinError(undefined);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleSwitchAssociateByPin();
                        }
                      }}
                      placeholder="4-digit PIN"
                      autoComplete="off"
                      className={`${inputClass} h-11 w-32 font-mono tracking-widest sm:h-9 sm:w-28`}
                    />
                    <button
                      type="button"
                      disabled={pinPending || staffPin.length !== 4}
                      onClick={() => void handleSwitchAssociateByPin()}
                      className="bg-primary text-primary-foreground h-11 rounded-md px-4 text-[12px] font-medium disabled:opacity-50 sm:h-9 sm:px-3 sm:text-[11.5px]"
                    >
                      {pinPending ? "…" : "Switch"}
                    </button>
                  </div>
                ) : null}
                {pinError ? (
                  <p className="text-danger text-[11px]">{pinError}</p>
                ) : pinNotice ? (
                  <p className="text-success text-[11px] font-medium">
                    {pinNotice}
                  </p>
                ) : null}
              </div>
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
              className={`${inputClass} h-11 sm:h-9`}
            />
          </BillField>
        </div>
      </Panel>

      {/* Main stack: Items table (top, full width) + Payment & Adjustments (bottom) */}
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <Panel className="flex min-h-0 flex-col">
          {/* Omni search/scan bar + Hold / Clear */}
          <div className="border-border flex flex-wrap items-center gap-2 border-b px-3 py-2">
            <div className="relative basis-full sm:min-w-[200px] sm:flex-1 sm:basis-auto">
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
                placeholder="Search item, shade or SKU…"
                autoComplete="off"
                className={`${inputClass} h-11 pr-11 pl-8 text-[14px] sm:h-9 sm:pr-8 sm:text-[13px]`}
              />
              {search ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    setSearch("");
                    searchRef.current?.focus();
                  }}
                  className="text-muted-foreground hover:text-foreground absolute top-1/2 right-0 grid size-10 -translate-y-1/2 place-items-center rounded sm:right-1.5 sm:size-7"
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
                          <li
                            key={group.variantId}
                            className="flex items-center justify-between"
                          >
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
                            <button
                              type="button"
                              onClick={() => togglePin(product.variantId)}
                              aria-label={
                                pinnedVariantIds.includes(product.variantId)
                                  ? `Unpin ${product.productName}`
                                  : `Pin ${product.productName}`
                              }
                              title={
                                pinnedVariantIds.includes(product.variantId)
                                  ? "Unpin from Quick Picks"
                                  : "Pin to Quick Picks"
                              }
                              className="text-muted-foreground hover:text-accent shrink-0 px-2.5 py-2"
                            >
                              <Star
                                className={`size-3.5 ${
                                  pinnedVariantIds.includes(product.variantId)
                                    ? "fill-accent text-accent"
                                    : ""
                                }`}
                                aria-hidden
                              />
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
              className={`${secondaryButtonClass} h-11 shrink-0 px-2.5 sm:h-9 ${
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

            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                try {
                  window.localStorage.setItem(
                    SCAN_SOUND_STORAGE_KEY,
                    next ? "1" : "0",
                  );
                } catch {
                  // Ignore storage failures.
                }
              }}
              aria-label={soundEnabled ? "Mute scan beep" : "Enable scan beep"}
              title={soundEnabled ? "Scan beep on" : "Scan beep off"}
              className={`${secondaryButtonClass} h-11 shrink-0 px-2.5 sm:h-9`}
            >
              {soundEnabled ? (
                <Volume2 className="size-4" aria-hidden />
              ) : (
                <VolumeX className="text-muted-foreground size-4" aria-hidden />
              )}
            </button>

            <div className="flex shrink-0 items-center gap-1">
              {heldBills.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setHeldOpen((v) => !v)}
                  className="border-warning/30 bg-warning-soft text-warning inline-flex h-11 items-center gap-1 rounded-md border px-2.5 text-[11.5px] font-medium sm:h-9 sm:px-2"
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
                aria-label="Hold bill for later"
                className="border-border hover:bg-surface-muted inline-flex h-11 items-center gap-1 rounded-md border px-2.5 text-[11.5px] font-medium disabled:opacity-40 sm:h-9 sm:px-2"
              >
                <Pause className="size-3" aria-hidden />
                <span className="hidden sm:inline">Hold</span>
              </button>
              <button
                type="button"
                disabled={cart.length === 0}
                onClick={clearCartWithConfirm}
                title="Clear bill"
                className="text-muted-foreground hover:bg-danger-soft hover:text-danger inline-flex h-11 items-center rounded-md px-2.5 text-[11.5px] font-medium disabled:opacity-40 sm:h-9 sm:px-2"
              >
                Clear
              </button>
            </div>
          </div>

          {pinnedProducts.length > 0 ? (
            <div className="border-border bg-surface-muted/40 flex items-center gap-1.5 overflow-x-auto border-b px-3 py-2">
              <span className="text-muted-foreground flex shrink-0 items-center gap-1 text-[10.5px] font-medium uppercase">
                <Star className="text-accent size-3 fill-current" aria-hidden />
                Quick
              </span>
              {pinnedProducts.map((p) => (
                <button
                  key={p.variantId}
                  type="button"
                  disabled={p.price === null}
                  onClick={() => {
                    addProduct(p);
                    searchRef.current?.focus();
                  }}
                  className="border-border bg-surface hover:border-accent hover:bg-accent-soft/40 flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11.5px] font-medium transition-colors active:scale-95 disabled:opacity-50"
                >
                  <span className="max-w-[140px] truncate">
                    {p.productName}
                  </span>
                  {p.price !== null ? (
                    <span className="text-muted-foreground tabular-nums">
                      {formatMoney(p.price)}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}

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
            <div className="flex min-h-0 flex-1 items-center justify-center px-4 py-8 text-center sm:py-10">
              <div>
                <p className="text-[13px] font-medium">No items yet</p>
                <p className="text-muted-foreground mt-1 text-[12px]">
                  Search item name, shade or SKU, or scan a barcode above.
                </p>
                <p className="text-muted-foreground mt-2 hidden text-[11px] sm:block">
                  {settings?.receiptHeader
                    ? `${settings.receiptHeader} · `
                    : ""}
                  F2 Search · F3 Customer · F4 Pay · F8 Complete
                </p>
              </div>
            </div>
          ) : (
            <>
              <ul className="divide-border divide-y sm:hidden">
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
                    <li key={line.key} className="space-y-3 px-3 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[13.5px] leading-snug font-semibold">
                            {line.productName}
                            {shade ? (
                              <span className="text-muted-foreground font-normal">
                                {" "}
                                · {shade}
                              </span>
                            ) : null}
                          </p>
                          <p className="text-muted-foreground mt-1 truncate font-mono text-[11px]">
                            {line.sku}
                            {line.batchNo ? ` · Batch ${line.batchNo}` : ""}
                            {line.expiryDate
                              ? ` · Exp ${formatDate(line.expiryDate)}`
                              : ""}
                          </p>
                          <p className="text-muted-foreground mt-0.5 truncate text-[11px]">
                            GST {line.gstRate}% · {line.available} avail
                            {line.presetDiscountPercent
                              ? ` · Preset ${line.presetDiscountPercent}%`
                              : ""}
                            {nearExp ? (
                              <span className="text-warning font-medium">
                                {" "}
                                · Near expiry
                              </span>
                            ) : null}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="text-[14px] font-semibold tabular-nums">
                            {formatMoney(computed.net)}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeLine(line.key)}
                            aria-label={`Remove ${line.productName}`}
                            className="text-muted-foreground hover:text-danger hover:bg-danger-soft grid size-11 place-items-center rounded-md"
                          >
                            <Trash2 className="size-4" aria-hidden />
                          </button>
                        </div>
                      </div>

                      {hasMultiplePrices ? (
                        <label className="block space-y-1">
                          <span className="text-muted-foreground text-[10.5px] font-medium tracking-[0.06em] uppercase">
                            Batch price
                          </span>
                          <select
                            aria-label={`Select batch price for ${line.productName}`}
                            value={line.key}
                            onChange={(event) => {
                              const target = pricedSiblings.find(
                                (b) => PosProductKey(b) === event.target.value,
                              );
                              if (target) switchLineBatch(line.key, target);
                            }}
                            className={`${selectClass} h-11 text-[13px]`}
                          >
                            {pricedSiblings.map((batch, index) => (
                              <option
                                key={PosProductKey(batch)}
                                value={PosProductKey(batch)}
                              >
                                {index === 0 ? "Old" : `Batch ${index + 1}`} ·{" "}
                                {formatMoney(batch.price!)} ({batch.available}{" "}
                                avail)
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : null}

                      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-2">
                        <div className="space-y-1">
                          <span className="text-muted-foreground block text-[10.5px] font-medium tracking-[0.06em] uppercase">
                            Qty
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Decrease quantity for ${line.productName}`}
                              onClick={() =>
                                updateLine(line.key, {
                                  qty: Math.max(1, line.qty - 1),
                                })
                              }
                              className="border-border bg-surface text-foreground hover:bg-surface-muted inline-flex size-11 shrink-0 items-center justify-center rounded-md border transition-colors"
                            >
                              <Minus className="size-4" aria-hidden />
                            </button>
                            <input
                              id={`bill-qty-m-${line.key}`}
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
                              className={`${inputClass} h-11 w-14 px-1 text-center text-[14px] tabular-nums`}
                            />
                            <button
                              type="button"
                              aria-label={`Increase quantity for ${line.productName}`}
                              onClick={() =>
                                updateLine(line.key, {
                                  qty: Math.min(line.available, line.qty + 1),
                                })
                              }
                              className="border-border bg-surface text-foreground hover:bg-surface-muted inline-flex size-11 shrink-0 items-center justify-center rounded-md border transition-colors"
                            >
                              <Plus className="size-4" aria-hidden />
                            </button>
                          </div>
                        </div>

                        <label className="min-w-0 flex-1 space-y-1">
                          <span className="text-muted-foreground block text-[10.5px] font-medium tracking-[0.06em] uppercase">
                            Price
                          </span>
                          {canOverride ? (
                            <input
                              id={`bill-price-m-${line.key}`}
                              aria-label={`Unit price for ${line.productName}`}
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
                              className={`${inputClass} h-11 w-full text-right text-[13px] tabular-nums`}
                            />
                          ) : (
                            <div className="border-border bg-surface flex h-11 items-center justify-end rounded-md border px-2.5 text-[13px] tabular-nums">
                              {formatMoney(line.unitPrice)}
                            </div>
                          )}
                        </label>

                        <label className="w-[92px] space-y-1">
                          <span className="text-muted-foreground block text-[10.5px] font-medium tracking-[0.06em] uppercase">
                            Disc.
                          </span>
                          <input
                            id={`bill-discount-m-${line.key}`}
                            aria-label={`Discount for ${line.productName}`}
                            type="number"
                            min={0}
                            step="0.01"
                            inputMode="decimal"
                            value={line.discountInput}
                            disabled={!canDiscount}
                            onChange={(event) =>
                              updateLine(line.key, {
                                discount: event.target.value,
                                discountEdited: true,
                              })
                            }
                            placeholder="0"
                            className={`${inputClass} h-11 w-full text-right text-[13px] tabular-nums`}
                          />
                        </label>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="hidden min-h-0 flex-1 overflow-auto sm:block">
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
                              {line.presetDiscountPercent
                                ? ` · Preset ${line.presetDiscountPercent}%`
                                : ""}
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
                                          PosProductKey(b) ===
                                          event.target.value,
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
                                <Plus
                                  className="size-3.5 shrink-0"
                                  aria-hidden
                                />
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
                              value={line.discountInput}
                              disabled={!canDiscount}
                              onChange={(event) =>
                                updateLine(line.key, {
                                  discount: event.target.value,
                                  discountEdited: true,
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
            </>
          )}
        </Panel>

        {/* Payment, adjustments & totals panel */}
        <Panel className="flex flex-col">
          <div className="border-border flex items-center justify-between gap-2 border-b px-3 py-2.5">
            <div className="flex items-center gap-2">
              <h2 className="text-[13px] font-semibold">
                <span className="sm:hidden">Payment &amp; checkout</span>
                <span className="hidden sm:inline">
                  Discounts, Payment &amp; Checkout
                </span>
              </h2>
              {nextInvoiceNo ? (
                <span className="border-border bg-surface-muted hidden rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold sm:inline">
                  {nextInvoiceNo}
                </span>
              ) : null}
            </div>
            {singleTender ? (
              <button
                type="button"
                onClick={addSplit}
                className="text-accent inline-flex min-h-10 items-center text-[12px] font-medium hover:underline sm:min-h-0 sm:text-[11.5px]"
              >
                <span className="sm:hidden">+ Split</span>
                <span className="hidden sm:inline">+ Split payment</span>
              </button>
            ) : null}
          </div>

          <div className="divide-border grid grid-cols-1 divide-y lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            {/* Column 1: Bill discount, coupon & extra charge */}
            <div className="order-2 space-y-2.5 p-3 lg:order-1">
              <div className="space-y-1">
                <span className={compactLabelClass}>Coupon code</span>
                {appliedCoupon ? (
                  <div className="border-success/40 bg-success-soft/40 flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-[12px]">
                    <span className="min-w-0 truncate">
                      <span className="font-mono font-semibold">
                        {appliedCoupon.code}
                      </span>
                      <span className="text-muted-foreground ml-1.5 tabular-nums">
                        −{formatMoney(couponDiscountAmount)}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedCoupon(null);
                        setCouponInput("");
                        setCouponError(undefined);
                      }}
                      aria-label="Remove coupon"
                      className="text-muted-foreground hover:text-foreground grid size-10 place-items-center rounded sm:size-6"
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5">
                      <input
                        aria-label="Coupon code"
                        type="text"
                        value={couponInput}
                        onChange={(event) => {
                          setCouponInput(event.target.value.toUpperCase());
                          if (couponError) setCouponError(undefined);
                        }}
                        placeholder="WELCOME10"
                        className={`${inputClass} h-11 flex-1 font-mono text-[13px] uppercase sm:h-8 sm:text-[12px]`}
                      />
                      <button
                        type="button"
                        disabled={
                          couponPending ||
                          !couponInput.trim() ||
                          cart.length === 0
                        }
                        onClick={async () => {
                          setCouponError(undefined);
                          setCouponPending(true);
                          const res = await validatePosCouponAction({
                            locationId,
                            code: couponInput.trim(),
                            subtotal: baseSubtotal,
                          });
                          setCouponPending(false);
                          if (res.ok) {
                            setAppliedCoupon(res.coupon);
                          } else {
                            setCouponError(res.error);
                          }
                        }}
                        className={`${secondaryButtonClass} h-11 px-3 text-[13px] sm:h-8 sm:px-2.5 sm:text-[12px]`}
                      >
                        {couponPending ? "…" : "Apply"}
                      </button>
                    </div>
                    {couponError ? (
                      <p role="alert" className="text-danger text-[11px]">
                        {couponError}
                      </p>
                    ) : null}
                    {coupons.length > 0 ? (
                      <div className="mt-2 space-y-1">
                        <p className="text-muted-foreground text-[10.5px] font-medium tracking-wide uppercase">
                          Available coupons
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {coupons.map((c) => {
                            const notStarted =
                              c.startsAt != null &&
                              mountNowMs < new Date(c.startsAt).getTime();
                            const expired =
                              c.endsAt != null &&
                              mountNowMs > new Date(c.endsAt).getTime();
                            const exhausted =
                              c.maxUses != null && c.usedCount >= c.maxUses;
                            const belowMin =
                              cart.length === 0 ||
                              baseSubtotal < c.minBillAmount;
                            const eligible =
                              !notStarted &&
                              !expired &&
                              !exhausted &&
                              !belowMin;
                            const offerLabel =
                              c.discountType === "percent"
                                ? `${c.discountValue}% off`
                                : `₹${c.discountValue} off`;
                            const lockReason = notStarted
                              ? "Not started"
                              : expired
                                ? "Expired"
                                : exhausted
                                  ? "Limit reached"
                                  : cart.length === 0
                                    ? c.minBillAmount > 0
                                      ? `Min ₹${c.minBillAmount}`
                                      : "Add items"
                                    : baseSubtotal < c.minBillAmount
                                      ? `Add ₹${Math.ceil(c.minBillAmount - baseSubtotal)} more`
                                      : offerLabel;
                            return (
                              <button
                                key={c.id}
                                type="button"
                                disabled={!eligible || couponPending}
                                title={
                                  c.description ?? `${c.code} · ${offerLabel}`
                                }
                                onClick={async () => {
                                  setCouponError(undefined);
                                  setCouponInput(c.code);
                                  setCouponPending(true);
                                  const res = await validatePosCouponAction({
                                    locationId,
                                    code: c.code,
                                    subtotal: baseSubtotal,
                                  });
                                  setCouponPending(false);
                                  if (res.ok) {
                                    setAppliedCoupon(res.coupon);
                                  } else {
                                    setCouponError(res.error);
                                  }
                                }}
                                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-left text-[11px] transition-colors ${
                                  eligible
                                    ? "border-success/40 bg-success-soft/40 text-foreground hover:bg-success-soft cursor-pointer"
                                    : "border-border bg-muted/40 text-muted-foreground cursor-not-allowed opacity-70"
                                }`}
                              >
                                {eligible ? (
                                  <Unlock
                                    className="text-success size-3 shrink-0"
                                    aria-hidden
                                  />
                                ) : (
                                  <Lock
                                    className="size-3 shrink-0"
                                    aria-hidden
                                  />
                                )}
                                <span className="font-mono font-semibold">
                                  {c.code}
                                </span>
                                <span className="text-muted-foreground">
                                  · {lockReason}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}
                {appliedPromo ? (
                  <div className="bg-success-soft/50 border-success/30 text-success mt-1.5 flex items-center justify-between rounded border px-2 py-1 text-[11.5px] font-medium">
                    <span>Auto-promo: {appliedPromo.promoName}</span>
                    <span>−{formatMoney(appliedPromo.discountAmount)}</span>
                  </div>
                ) : bestPromo && appliedCoupon ? (
                  <p className="text-muted-foreground mt-1 text-[11px]">
                    Auto-promo ({bestPromo.promoName}) paused — promos cannot
                    stack with coupons.
                  </p>
                ) : null}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className={compactLabelClass}>
                    Bill discount (prorated)
                  </span>
                  {appliedCoupon ? (
                    <span className="text-muted-foreground text-[11px]">
                      Coupon applied
                    </span>
                  ) : allowBillDiscount ? (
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
                          className={`rounded px-2.5 py-1.5 font-medium sm:px-2 sm:py-0.5 ${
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
                {!appliedCoupon &&
                allowBillDiscount &&
                billDiscountType !== "none" ? (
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
                      className={`${inputClass} h-11 w-28 text-[14px] tabular-nums sm:h-8 sm:text-[13px] ${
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
                    className={`${inputClass} h-11 text-[13px] sm:h-8 sm:text-[12px]`}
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
                    className={`${inputClass} h-11 text-right text-[13px] tabular-nums sm:h-8 sm:text-[12px]`}
                  />
                </div>
              </div>

              {customerHistory?.externalCustomerId || verifiedWalletToken ? (
                <div className="border-border bg-surface-muted/40 space-y-2.5 rounded-md border p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={compactLabelClass}>
                      MWallet &amp; MCoins
                    </span>
                    {loyaltyUsedTotal > 0 ? (
                      <span className="text-accent text-[11px] font-semibold tabular-nums">
                        Using {formatMoney(loyaltyUsedTotal)} · Rem{" "}
                        {formatMoney(remainingAfterLoyalty)}
                      </span>
                    ) : null}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium">MWallet</span>
                      {verifiedWalletToken ? (
                        <span className="text-success font-medium tabular-nums">
                          Avail {formatMoney(verifiedWalletToken.walletBalance)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          Locked (scan barcode)
                        </span>
                      )}
                    </div>
                    {verifiedWalletToken ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          aria-label="MWallet amount to use"
                          type="number"
                          min="0"
                          step="0.01"
                          max={verifiedWalletToken.walletBalance}
                          disabled={verifiedWalletToken.walletBalance <= 0}
                          value={mwalletUseAmount}
                          onChange={(e) => setMwalletUseAmount(e.target.value)}
                          placeholder="0.00"
                          className={`${inputClass} h-11 text-right text-[13px] tabular-nums sm:h-8 sm:text-[12px]`}
                        />
                        <button
                          type="button"
                          disabled={
                            verifiedWalletToken.walletBalance <= 0 ||
                            totals.total <= 0
                          }
                          onClick={() => {
                            const avail = verifiedWalletToken.walletBalance;
                            const cap = round2(
                              Math.max(0, totals.total - mcoinsUseNum),
                            );
                            const amt = round2(Math.min(avail, cap));
                            setMwalletUseAmount(amt > 0 ? String(amt) : "");
                          }}
                          className="border-border bg-surface hover:bg-surface-muted inline-flex h-11 shrink-0 items-center rounded-md border px-3 text-[12px] font-medium disabled:opacity-45 sm:h-8 sm:px-2.5 sm:text-[11px]"
                        >
                          Max
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={walletCodeInput}
                          onChange={(e) => setWalletCodeInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleVerifyWalletBarcode();
                            }
                          }}
                          placeholder="MW-XXXXXXXX"
                          className={`${inputClass} h-11 font-mono text-[13px] uppercase sm:h-8 sm:text-[12px]`}
                        />
                        <button
                          type="button"
                          disabled={walletVerifying || !walletCodeInput.trim()}
                          onClick={() => void handleVerifyWalletBarcode()}
                          className="border-border bg-surface hover:bg-surface-muted inline-flex h-11 shrink-0 items-center rounded-md border px-3 text-[12px] font-medium disabled:opacity-45 sm:h-8 sm:px-2.5 sm:text-[11px]"
                        >
                          {walletVerifying ? "…" : "Verify"}
                        </button>
                      </div>
                    )}
                    {walletVerifyError ? (
                      <p className="text-danger text-[10.5px]">
                        {walletVerifyError}
                      </p>
                    ) : null}
                    {mwalletInvalid ? (
                      <p className="text-danger text-[10.5px]">
                        Exceeds MWallet balance
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium">MCoins (₹1/coin)</span>
                      {verifiedMcoins ? (
                        <span className="text-success font-medium tabular-nums">
                          Avail{" "}
                          {verifiedMcoins.coinBalance.toLocaleString("en-IN")}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          Locked (enter PIN)
                        </span>
                      )}
                    </div>
                    {verifiedMcoins ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          aria-label="MCoins to redeem"
                          type="number"
                          min="0"
                          step="1"
                          max={verifiedMcoins.coinBalance}
                          disabled={verifiedMcoins.coinBalance <= 0}
                          value={mcoinsUseAmount}
                          onChange={(e) =>
                            setMcoinsUseAmount(
                              e.target.value.replace(/\D/g, ""),
                            )
                          }
                          placeholder="0"
                          className={`${inputClass} h-11 text-right text-[13px] tabular-nums sm:h-8 sm:text-[12px]`}
                        />
                        <button
                          type="button"
                          disabled={
                            verifiedMcoins.coinBalance <= 0 || totals.total <= 0
                          }
                          onClick={() => {
                            const avail = verifiedMcoins.coinBalance;
                            const cap = Math.floor(
                              Math.max(0, totals.total - mwalletUseNum),
                            );
                            const amt = Math.floor(Math.min(avail, cap));
                            setMcoinsUseAmount(amt > 0 ? String(amt) : "");
                          }}
                          className="border-border bg-surface hover:bg-surface-muted inline-flex h-11 shrink-0 items-center rounded-md border px-3 text-[12px] font-medium disabled:opacity-45 sm:h-8 sm:px-2.5 sm:text-[11px]"
                        >
                          Max
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={mcoinsPinInput}
                          onChange={(e) =>
                            setMcoinsPinInput(
                              e.target.value.replace(/\D/g, "").slice(0, 4),
                            )
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleVerifyMcoinsPin();
                            }
                          }}
                          placeholder="4-digit PIN"
                          className={`${inputClass} h-11 font-mono text-[13px] tracking-[0.25em] sm:h-8 sm:text-[12px]`}
                        />
                        <button
                          type="button"
                          disabled={
                            mcoinsVerifying ||
                            mcoinsPinInput.trim().length !== 4
                          }
                          onClick={() => void handleVerifyMcoinsPin()}
                          className="border-border bg-surface hover:bg-surface-muted inline-flex h-11 shrink-0 items-center rounded-md border px-3 text-[12px] font-medium disabled:opacity-45 sm:h-8 sm:px-2.5 sm:text-[11px]"
                        >
                          {mcoinsVerifying ? "…" : "Verify"}
                        </button>
                      </div>
                    )}
                    {mcoinsVerifyError ? (
                      <p className="text-danger text-[10.5px]">
                        {mcoinsVerifyError}
                      </p>
                    ) : null}
                    {mcoinsInvalid ? (
                      <p className="text-danger text-[10.5px]">
                        Whole coins up to available balance
                      </p>
                    ) : null}
                  </div>
                  {loyaltyExceedsTotal ? (
                    <p className="text-danger text-[11px]">
                      MWallet + MCoins cannot exceed bill total.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* Column 2: Payment method, tenders & verification */}
            <div className="order-1 space-y-3 p-3 lg:order-2">
              {/* Gift card redemption */}
              <div className="border-border bg-surface-muted/40 space-y-1.5 rounded-md border p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-semibold">
                    Gift card / store credit
                  </span>
                  {appliedGiftCard ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedGiftCard(null);
                        setGiftCardUseAmount("");
                        setGiftCardInput("");
                      }}
                      className="text-muted-foreground hover:text-foreground text-[11px] underline"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
                {appliedGiftCard ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-success font-mono text-[11.5px] font-semibold">
                      {appliedGiftCard.code} (Bal:{" "}
                      {formatMoney(appliedGiftCard.balance)})
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={appliedGiftCard.balance}
                      step="0.01"
                      value={giftCardUseAmount}
                      onChange={(e) => setGiftCardUseAmount(e.target.value)}
                      aria-label="Gift card amount to use"
                      className={`${inputClass} h-8 w-24 text-right text-[12px]`}
                    />
                  </div>
                ) : (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={giftCardInput}
                      onChange={(e) => {
                        setGiftCardInput(e.target.value.toUpperCase());
                        if (giftCardError) setGiftCardError(undefined);
                      }}
                      placeholder="GC-XXXXXXXX"
                      className={`${inputClass} h-8 flex-1 font-mono text-[12px] uppercase`}
                    />
                    <button
                      type="button"
                      disabled={
                        giftCardPending ||
                        !giftCardInput.trim() ||
                        cart.length === 0
                      }
                      onClick={async () => {
                        setGiftCardError(undefined);
                        setGiftCardPending(true);
                        const res = await validatePosGiftCardAction(
                          giftCardInput.trim(),
                        );
                        setGiftCardPending(false);
                        if (res.ok) {
                          setAppliedGiftCard(res.giftCard);
                          const autoUse = Math.min(
                            res.giftCard.balance,
                            remainingAfterLoyalty,
                          );
                          setGiftCardUseAmount(
                            autoUse > 0 ? autoUse.toFixed(2) : "",
                          );
                        } else {
                          setGiftCardError(res.error);
                        }
                      }}
                      className={`${secondaryButtonClass} h-8 px-2.5 text-[11.5px]`}
                    >
                      {giftCardPending ? "…" : "Apply"}
                    </button>
                  </div>
                )}
                {giftCardError ? (
                  <p className="text-danger text-[11px]">{giftCardError}</p>
                ) : null}
                {giftCardInvalid ? (
                  <p className="text-danger text-[11px]">
                    Cannot exceed gift card balance.
                  </p>
                ) : null}
              </div>
              {singleTender ? (
                <>
                  <div
                    role="group"
                    aria-label="Payment method"
                    className="grid grid-cols-3 gap-2"
                  >
                    {BASE_METHODS.map((method) => {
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
                          className={`h-11 rounded-md border text-[13px] font-medium transition-colors sm:h-9 sm:text-[12.5px] ${
                            active
                              ? "border-accent bg-accent-soft text-accent-foreground"
                              : "border-border bg-surface hover:bg-surface-muted"
                          }`}
                        >
                          {tenderMethodLabel(method)}
                        </button>
                      );
                    })}
                  </div>
                  <BillField
                    label={
                      loyaltyUsedTotal > 0
                        ? `Remaining to pay (${formatMoney(remainingAfterLoyalty)})`
                        : "Amount received"
                    }
                    htmlFor="bill-tender-amount"
                  >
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
                      placeholder={remainingAfterLoyalty.toFixed(2)}
                      className={`${inputClass} h-11 text-[14px] tabular-nums sm:h-9 sm:text-[13px]`}
                    />
                    <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-[12px]">
                      <input
                        type="checkbox"
                        checked={
                          remainingAfterLoyalty > 0 &&
                          tenders[0].amount.trim() !== "" &&
                          Math.abs(
                            (Number(tenders[0].amount) || 0) -
                              remainingAfterLoyalty,
                          ) < 0.005
                        }
                        disabled={remainingAfterLoyalty <= 0}
                        onChange={(event) =>
                          updateTender(0, {
                            amount:
                              event.target.checked && remainingAfterLoyalty > 0
                                ? remainingAfterLoyalty.toFixed(2)
                                : "",
                          })
                        }
                        className="border-border accent-accent size-4 rounded disabled:opacity-50"
                      />
                      <span className="font-medium">
                        Mark remaining as paid
                        {remainingAfterLoyalty > 0 ? (
                          <span className="text-muted-foreground font-normal tabular-nums">
                            {" "}
                            ({formatMoney(remainingAfterLoyalty)})
                          </span>
                        ) : null}
                      </span>
                    </label>
                    <p className="text-muted-foreground mt-1 text-[11px]">
                      Leave blank for full total, or enter less to keep a
                      balance unpaid.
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
                        className={`${inputClass} h-11 sm:h-9`}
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
                            className="border-border bg-surface hover:bg-surface-muted inline-flex h-11 items-center rounded border px-2.5 text-[11px] font-medium sm:h-auto sm:px-1.5 sm:py-0.5 sm:text-[10px]"
                          >
                            Exact
                          </button>
                          {QUICK_CASH.map((amt) => (
                            <button
                              key={amt}
                              type="button"
                              onClick={() => setCashReceived(String(amt))}
                              className="border-border bg-surface hover:bg-surface-muted inline-flex h-9 items-center rounded border px-2.5 text-[11px] font-medium tabular-nums sm:h-auto sm:px-1.5 sm:py-0.5 sm:text-[10px]"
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
                          className={`${inputClass} h-11 w-28 text-[14px] tabular-nums sm:h-7 sm:text-[12px]`}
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
                          className={`${selectClass} h-11 sm:h-9`}
                        >
                          {(customerHistory?.externalCustomerId ||
                          verifiedWalletToken
                            ? ALL_METHODS
                            : BASE_METHODS
                          ).map((method) => (
                            <option key={method} value={method}>
                              {tenderMethodLabel(method)}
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
                          className={`${inputClass} h-11 text-right tabular-nums sm:h-9`}
                        />
                        <input
                          aria-label={`Payment ${index + 1} reference`}
                          value={tender.reference}
                          onChange={(event) =>
                            updateTender(index, {
                              reference: event.target.value,
                            })
                          }
                          maxLength={80}
                          placeholder="Ref"
                          className={`${inputClass} h-11 sm:h-9`}
                        />
                        <button
                          type="button"
                          aria-label="Remove payment"
                          onClick={() => removeTender(index)}
                          className="text-muted-foreground hover:text-danger grid size-11 place-items-center rounded sm:size-7"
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

              {usesMwallet ? (
                <div className="border-border bg-surface-muted/60 space-y-1.5 rounded-md border p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold">
                      MWallet Barcode Verification
                    </span>
                    {verifiedWalletToken ? (
                      <span className="bg-success-soft text-success rounded px-1.5 py-0.5 text-[10px] font-semibold">
                        Verified ({verifiedWalletToken.code})
                      </span>
                    ) : (
                      <span className="text-warning text-[10.5px] font-medium">
                        Required
                      </span>
                    )}
                  </div>
                  {!verifiedWalletToken ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={walletCodeInput}
                        onChange={(e) => setWalletCodeInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleVerifyWalletBarcode();
                          }
                        }}
                        placeholder="Scan or enter MW-XXXXXXXX"
                        className={`${inputClass} h-11 font-mono text-[13px] uppercase sm:h-8 sm:text-[12px]`}
                      />
                      <button
                        type="button"
                        disabled={walletVerifying || !walletCodeInput.trim()}
                        onClick={() => void handleVerifyWalletBarcode()}
                        className={`${secondaryButtonClass} h-11 shrink-0 px-3 text-[12px] sm:h-8 sm:px-2.5 sm:text-[11.5px]`}
                      >
                        {walletVerifying ? "Checking…" : "Verify"}
                      </button>
                    </div>
                  ) : null}
                  {walletVerifyError ? (
                    <p role="alert" className="text-danger text-[11px]">
                      {walletVerifyError}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {usesMcoins ? (
                <div className="border-border bg-surface-muted/60 space-y-1.5 rounded-md border p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold">
                      MCoins 4-Digit PIN
                    </span>
                    {verifiedMcoins ? (
                      <span className="bg-success-soft text-success rounded px-1.5 py-0.5 text-[10px] font-semibold">
                        PIN verified
                      </span>
                    ) : (
                      <span className="text-warning text-[10.5px] font-medium">
                        Required
                      </span>
                    )}
                  </div>
                  {!verifiedMcoins ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={mcoinsPinInput}
                        onChange={(e) =>
                          setMcoinsPinInput(
                            e.target.value.replace(/\D/g, "").slice(0, 4),
                          )
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleVerifyMcoinsPin();
                          }
                        }}
                        placeholder="4-digit PIN"
                        className={`${inputClass} h-11 font-mono text-[13px] tracking-[0.25em] sm:h-8 sm:text-[12px]`}
                      />
                      <button
                        type="button"
                        disabled={
                          mcoinsVerifying || mcoinsPinInput.trim().length !== 4
                        }
                        onClick={() => void handleVerifyMcoinsPin()}
                        className={`${secondaryButtonClass} h-11 shrink-0 px-3 text-[12px] sm:h-8 sm:px-2.5 sm:text-[11.5px]`}
                      >
                        {mcoinsVerifying ? "Checking…" : "Verify PIN"}
                      </button>
                    </div>
                  ) : null}
                  {mcoinsVerifyError ? (
                    <p role="alert" className="text-danger text-[11px]">
                      {mcoinsVerifyError}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* Column 3: Totals & Complete sale */}
            <div className="order-3 flex flex-col justify-between space-y-3 p-3">
              <div className="space-y-2">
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
                {canRoundUp ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground text-[11px]">
                      Decimal total
                    </span>
                    <button
                      type="button"
                      onClick={() => setRoundUpTotal((v) => !v)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
                        roundUpTotal
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-surface-muted/60 text-foreground hover:bg-surface-muted"
                      }`}
                    >
                      {roundUpTotal
                        ? `Rounded up (+${formatMoney(roundUpDelta)})`
                        : `Round up to ${formatMoney(Math.ceil(totalsBeforeRoundUp.total))}`}
                    </button>
                  </div>
                ) : null}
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
                {estimatedEarnedCoins > 0 ? (
                  <div className="text-success flex justify-between text-[12px] font-medium tabular-nums">
                    <span>mCoins reward</span>
                    <span>
                      +{estimatedEarnedCoins} mCoin
                      {estimatedEarnedCoins === 1 ? "" : "s"}
                    </span>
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
                    className={`${primaryButtonClass} h-11 w-full sm:h-9`}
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
                      className={`${secondaryButtonClass} h-11 flex-1 gap-1.5 sm:h-9`}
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
                      className="border-border bg-surface h-11 rounded-md border px-2 text-[13px] font-medium sm:h-9 sm:text-[12px]"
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
                    A discount cannot exceed its line total, and prices cannot
                    be negative.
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
            </div>
          </div>
        </Panel>
      </div>

      {/* Mobile sticky footer */}
      <div className="bg-surface border-border shadow-raised fixed right-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] left-0 z-30 flex items-center justify-between gap-3 border-t px-4 py-2.5 lg:bottom-0 lg:hidden">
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
          className={`${primaryButtonClass} h-11 px-4`}
        >
          {pending ? "Saving…" : "Complete sale"}
        </button>
      </div>

      <CustomerHistoryDrawer
        open={historyOpen}
        loading={historyLoading}
        error={historyError}
        detail={customerHistory}
        products={products}
        onClose={() => setHistoryOpen(false)}
        onAddProduct={(product) => {
          addProduct(product);
          setHistoryOpen(false);
        }}
      />
    </form>
  );
}
