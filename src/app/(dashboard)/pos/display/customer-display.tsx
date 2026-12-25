"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  CheckCircle2,
  Lock,
  LockOpen,
  Maximize2,
  QrCode,
  ShoppingBag,
  Sparkles,
  Tag,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  buildUpiUri,
  POS_DISPLAY_BROADCAST,
  posDisplayChannelName,
  type PosDisplayState,
} from "@/lib/pos-display";
import { formatMoney } from "@/lib/format";

export function CustomerDisplay({
  locations,
  initialLocationId,
  initialLocationName,
  initialUpiId,
  initialUpiPayeeName,
}: {
  locations: { id: string; code: string; name: string }[];
  initialLocationId: string;
  initialLocationName: string;
  initialUpiId: string | null;
  initialUpiPayeeName: string | null;
}) {
  const router = useRouter();
  const [state, setState] = useState<PosDisplayState>({
    locationId: initialLocationId,
    locationName: initialLocationName,
    status: "idle",
    items: [],
    subtotal: 0,
    discountTotal: 0,
    extraCharge: 0,
    walletUsed: 0,
    coinsUsed: 0,
    grandTotal: 0,
    payableTotal: 0,
    upiId: initialUpiId,
    upiPayeeName: initialUpiPayeeName,
    updatedAt: 0,
  });
  const [qrState, setQrState] = useState<{ uri: string; url: string } | null>(
    null,
  );
  const [appQrUrl, setAppQrUrl] = useState<string | null>(null);
  const [locked, setLocked] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.sessionStorage.getItem("tms:pos-display-locked") === "1";
    } catch {
      return false;
    }
  });
  const [unlockHolding, setUnlockHolding] = useState(false);
  const unlockTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      if (locked) {
        window.sessionStorage.setItem("tms:pos-display-locked", "1");
      } else {
        window.sessionStorage.removeItem("tms:pos-display-locked");
      }
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }, [locked]);

  useEffect(() => {
    return () => {
      if (unlockTimerRef.current !== null) {
        window.clearTimeout(unlockTimerRef.current);
      }
    };
  }, []);

  function startUnlockHold() {
    if (unlockTimerRef.current !== null) {
      window.clearTimeout(unlockTimerRef.current);
    }
    setUnlockHolding(true);
    unlockTimerRef.current = window.setTimeout(() => {
      setUnlockHolding(false);
      setLocked(false);
      unlockTimerRef.current = null;
    }, 1500);
  }

  function cancelUnlockHold() {
    if (unlockTimerRef.current !== null) {
      window.clearTimeout(unlockTimerRef.current);
      unlockTimerRef.current = null;
    }
    setUnlockHolding(false);
  }

  function lockDisplay() {
    setLocked(true);
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }

  const appInstallUrl =
    process.env.NEXT_PUBLIC_STOREFRONT_URL ||
    "https://themakeupstorewangkhei.com";

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(appInstallUrl, { width: 220, margin: 1 })
      .then((url) => {
        if (!cancelled) setAppQrUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [appInstallUrl]);

  useEffect(() => {
    function applyIncoming(incoming: PosDisplayState) {
      if (incoming.locationId !== initialLocationId) return;
      setState((prev) => ({
        ...incoming,
        upiId: incoming.upiId ?? prev.upiId,
        upiPayeeName: incoming.upiPayeeName ?? prev.upiPayeeName,
      }));
    }

    // 1. Same-PC second monitor sync via BroadcastChannel
    const bc =
      typeof BroadcastChannel !== "undefined"
        ? new BroadcastChannel(POS_DISPLAY_BROADCAST)
        : null;
    if (bc) {
      bc.onmessage = (event: MessageEvent<PosDisplayState>) => {
        if (event.data) applyIncoming(event.data);
      };
    }

    // 2. Separate tablet sync via Supabase Realtime
    const supabase = createClient();
    const channel = supabase
      .channel(posDisplayChannelName(initialLocationId))
      .on("broadcast", { event: "state" }, (payload) => {
        const next = payload.payload as PosDisplayState | undefined;
        if (next) applyIncoming(next);
      })
      .subscribe();

    return () => {
      bc?.close();
      void supabase.removeChannel(channel);
    };
  }, [initialLocationId]);

  const effectiveUpiId = state.upiId ?? initialUpiId;
  const effectivePayee =
    state.upiPayeeName ?? initialUpiPayeeName ?? "THE MAKEUP STORE";
  const qrAmount = state.upiAmount ?? state.payableTotal;

  const upiUri = useMemo(() => {
    if (
      !effectiveUpiId ||
      state.status !== "cart" ||
      !state.showUpiQr ||
      qrAmount <= 0
    ) {
      return null;
    }
    return buildUpiUri({
      upiId: effectiveUpiId,
      payeeName: effectivePayee,
      amount: qrAmount,
      note: state.invoiceNo ? `Bill ${state.invoiceNo}` : "POS Purchase",
    });
  }, [
    effectiveUpiId,
    effectivePayee,
    state.status,
    state.showUpiQr,
    qrAmount,
    state.invoiceNo,
  ]);

  useEffect(() => {
    let cancelled = false;
    if (!upiUri) return;
    void QRCode.toDataURL(upiUri, {
      width: 280,
      margin: 1,
      errorCorrectionLevel: "M",
    }).then((url) => {
      if (!cancelled) setQrState({ uri: upiUri, url });
    });
    return () => {
      cancelled = true;
    };
  }, [upiUri]);

  const qrDataUrl = upiUri && qrState?.uri === upiUri ? qrState.url : null;

  useEffect(() => {
    if (state.status !== "paid") return;
    const timer = window.setTimeout(() => {
      setState((prev) =>
        prev.status === "paid"
          ? {
              ...prev,
              status: "idle",
              items: [],
              customerName: null,
              verifiedWalletBalance: null,
              verifiedCoinsBalance: null,
              invoiceNo: null,
              payableTotal: 0,
              grandTotal: 0,
            }
          : prev,
      );
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [state.status]);

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void document.documentElement.requestFullscreen();
    }
  }

  return (
    <div
      className={
        locked
          ? "bg-background text-foreground fixed inset-0 z-50 flex flex-col justify-between gap-4 overflow-y-auto p-4 select-none sm:p-6"
          : "bg-background text-foreground flex min-h-[calc(100vh-5rem)] flex-col justify-between gap-4 rounded-xl border p-4 sm:p-6"
      }
    >
      <header
        className={`border-border flex flex-wrap items-center justify-between gap-3 border-b pb-3 ${locked ? "pointer-events-none" : ""}`}
      >
        <div>
          <p className="text-muted-foreground text-[11px] font-semibold tracking-[0.14em] uppercase">
            THE MAKEUP STORE
          </p>
          <h1 className="text-[18px] font-semibold tracking-tight">
            {state.locationName}
            {state.stationName ? ` · ${state.stationName}` : ""}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {state.customerName ? (
            <span className="border-border bg-surface-muted rounded-md border px-2.5 py-1 text-[12px] font-medium">
              {state.customerName}
            </span>
          ) : null}
          {state.verifiedWalletBalance != null ? (
            <span className="border-success/30 bg-success-soft text-success rounded-md border px-2.5 py-1 text-[12px] font-medium tabular-nums">
              MWallet: {formatMoney(state.verifiedWalletBalance)}
            </span>
          ) : null}
          {state.verifiedCoinsBalance != null ? (
            <span className="border-success/30 bg-success-soft text-success rounded-md border px-2.5 py-1 text-[12px] font-medium tabular-nums">
              MCoins: {state.verifiedCoinsBalance.toLocaleString("en-IN")}
            </span>
          ) : null}
          {!locked && locations.length > 1 ? (
            <select
              value={initialLocationId}
              onChange={(e) =>
                router.push(`/pos/display?loc=${e.target.value}`)
              }
              aria-label="Select branch"
              className="border-border bg-surface rounded-md border px-2.5 py-1.5 text-[12px]"
            >
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.code} · {loc.name}
                </option>
              ))}
            </select>
          ) : null}
          {!locked ? (
            <>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="border-border bg-surface hover:bg-surface-muted inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[12px] font-medium"
              >
                <Maximize2 className="size-3.5" aria-hidden />
                Fullscreen
              </button>
              <button
                type="button"
                onClick={lockDisplay}
                className="border-border bg-surface hover:bg-surface-muted inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[12px] font-medium"
              >
                <Lock className="size-3.5" aria-hidden />
                Lock display
              </button>
            </>
          ) : null}
        </div>
      </header>

      <div
        className={`flex flex-1 flex-col ${locked ? "pointer-events-none" : ""}`}
      >
        {state.status === "paid" ? (
          <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
            <div className="bg-success-soft text-success mb-4 flex size-16 items-center justify-center rounded-full">
              <CheckCircle2 className="size-9" aria-hidden />
            </div>
            <h2 className="text-[28px] font-semibold tracking-tight">
              Thank you for shopping!
            </h2>
            <p className="text-muted-foreground mt-1 text-[15px]">
              Payment received
              {state.invoiceNo ? ` · Bill ${state.invoiceNo}` : ""}
            </p>
            <p className="mt-4 text-[32px] font-bold tabular-nums">
              {formatMoney(state.grandTotal)}
            </p>
          </div>
        ) : state.items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
            <div className="bg-surface-muted text-muted-foreground mb-4 flex size-14 items-center justify-center rounded-full">
              <ShoppingBag className="size-7" aria-hidden />
            </div>
            <h2 className="text-[22px] font-semibold tracking-tight">
              Welcome to THE MAKEUP STORE
            </h2>
            <p className="text-muted-foreground mt-1.5 max-w-md text-[13.5px]">
              Items scanned at the billing counter will appear here live with
              your total and UPI payment QR.
            </p>
            {appQrUrl ? (
              <div className="bg-surface border-border mt-6 flex flex-col items-center rounded-xl border p-4 shadow-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={appQrUrl}
                  alt="Install THE MAKEUP STORE App"
                  className="size-36 rounded-md bg-white p-1.5"
                />
                <p className="mt-2.5 text-[12.5px] font-semibold">
                  Install THE MAKEUP STORE App
                </p>
                <p className="text-muted-foreground mt-0.5 text-[11px]">
                  Earn 1 mCoin per ₹100 on every in-store &amp; online purchase
                </p>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="grid flex-1 gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.85fr)]">
            <div className="bg-surface border-border overflow-hidden rounded-lg border">
              <div className="bg-surface-muted/60 text-muted-foreground border-b px-4 py-2.5 text-[11px] font-semibold tracking-[0.08em] uppercase">
                Your items ({state.items.reduce((s, i) => s + i.qty, 0)})
              </div>
              <ul className="divide-border max-h-[55vh] divide-y overflow-y-auto">
                {state.items.map((item, idx) => (
                  <li
                    key={`${item.sku}-${idx}`}
                    className="flex items-center justify-between gap-4 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[14.5px] font-medium">
                        {item.name}
                      </p>
                      <p className="text-muted-foreground text-[12px] tabular-nums">
                        {item.qty} × {formatMoney(item.unitPrice)}
                      </p>
                    </div>
                    <p className="shrink-0 text-[15px] font-semibold tabular-nums">
                      {formatMoney(item.lineTotal)}
                    </p>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-col justify-between gap-4">
              <div className="bg-surface border-border space-y-2.5 rounded-lg border p-4">
                <div className="flex justify-between text-[13.5px]">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span className="tabular-nums">
                    {formatMoney(state.subtotal)}
                  </span>
                </div>
                {state.discountTotal > 0 ||
                state.couponCode ||
                state.promoName ? (
                  <div className="border-success/30 bg-success-soft text-success flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-[13px] font-semibold">
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <Tag className="size-3.5 shrink-0" aria-hidden />
                      <span className="truncate">
                        {state.couponCode
                          ? `Coupon ${state.couponCode}`
                          : state.promoName
                            ? `Promo · ${state.promoName}`
                            : "Discount"}
                      </span>
                    </span>
                    <span className="shrink-0 tabular-nums">
                      You save {formatMoney(state.discountTotal)}
                    </span>
                  </div>
                ) : null}
                {state.extraCharge > 0 ? (
                  <div className="flex justify-between text-[13.5px]">
                    <span className="text-muted-foreground">Extra charge</span>
                    <span className="tabular-nums">
                      +{formatMoney(state.extraCharge)}
                    </span>
                  </div>
                ) : null}
                {state.walletUsed > 0 ? (
                  <div className="text-success flex justify-between text-[13.5px]">
                    <span>MWallet</span>
                    <span className="tabular-nums">
                      −{formatMoney(state.walletUsed)}
                    </span>
                  </div>
                ) : null}
                {state.coinsUsed > 0 ? (
                  <div className="text-success flex justify-between text-[13.5px]">
                    <span>MCoins</span>
                    <span className="tabular-nums">
                      −{formatMoney(state.coinsUsed)}
                    </span>
                  </div>
                ) : null}
                <div className="border-border flex items-baseline justify-between border-t pt-3">
                  <span className="text-[15px] font-semibold">
                    Total payable
                  </span>
                  <span className="text-[28px] font-bold tabular-nums">
                    {formatMoney(state.payableTotal)}
                  </span>
                </div>
                {state.paymentModeLabel ? (
                  <div className="flex items-center justify-between pt-1 text-[13px]">
                    <span className="text-muted-foreground">Payment mode</span>
                    <span className="border-border bg-surface-muted rounded-md border px-2.5 py-0.5 font-semibold">
                      {state.paymentModeLabel}
                    </span>
                  </div>
                ) : null}
                {state.splitBreakdown && state.splitBreakdown.length > 1 ? (
                  <div className="border-primary/25 bg-primary/5 mt-2 space-y-1.5 rounded-md border p-2.5">
                    <p className="text-primary text-[10.5px] font-semibold tracking-[0.08em] uppercase">
                      Payment breakdown
                    </p>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {state.splitBreakdown.map((part, idx) => (
                        <div
                          key={`${part.method}-${idx}`}
                          className="bg-surface border-border flex items-center justify-between rounded border px-2.5 py-1.5 text-[12.5px]"
                        >
                          <span className="font-medium">{part.method}</span>
                          <span className="font-semibold tabular-nums">
                            {formatMoney(part.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
                {state.isMember ? (
                  <div className="flex items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50/80 px-3 py-2 text-[12.5px] font-semibold text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                    <span className="inline-flex items-center gap-1.5">
                      <Sparkles className="size-3.5 shrink-0" aria-hidden />
                      <span>mCoins Reward</span>
                    </span>
                    <span className="tabular-nums">
                      {(state.earnedCoins ?? 0) > 0
                        ? `+${state.earnedCoins} mCoin${state.earnedCoins === 1 ? "" : "s"}`
                        : "Spend ₹100+ to earn"}
                    </span>
                  </div>
                ) : null}
              </div>

              {!state.isMember && appQrUrl ? (
                <div className="bg-surface border-border flex items-center gap-3.5 rounded-lg border p-3.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={appQrUrl}
                    alt="Install THE MAKEUP STORE App"
                    className="size-20 shrink-0 rounded-md bg-white p-1 shadow-xs"
                  />
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-semibold">
                      Don&apos;t have the app yet?
                    </p>
                    <p className="text-muted-foreground mt-0.5 text-[11.5px]">
                      Scan to install THE MAKEUP STORE &amp; earn{" "}
                      <span className="text-foreground font-semibold">
                        1 mCoin per ₹100
                      </span>{" "}
                      on your bills.
                    </p>
                  </div>
                </div>
              ) : null}

              {state.payableTotal === 0 &&
              (state.walletUsed > 0 || state.coinsUsed > 0) ? (
                <div className="border-success/30 bg-success-soft text-success flex items-center justify-center gap-2 rounded-lg border p-4 text-[13px] font-semibold">
                  <CheckCircle2 className="size-4" aria-hidden />
                  <span>Covered by MWallet / MCoins · ₹0.00 due</span>
                </div>
              ) : qrDataUrl && effectiveUpiId ? (
                <div className="bg-surface border-border flex flex-col items-center rounded-lg border p-5 text-center">
                  <p className="text-[13px] font-semibold">
                    Scan &amp; Pay with any UPI App
                  </p>
                  <div className="mt-3 rounded-lg bg-white p-3 shadow-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt={`UPI QR for ${formatMoney(qrAmount)}`}
                      className="size-52"
                    />
                  </div>
                  <p className="mt-2.5 font-mono text-[12px] font-medium">
                    {effectiveUpiId}
                  </p>
                  <p className="text-muted-foreground mt-0.5 text-[11.5px]">
                    GPay · PhonePe · Paytm · BHIM · {formatMoney(qrAmount)}
                  </p>
                </div>
              ) : (
                <div className="bg-surface border-border text-muted-foreground flex items-center justify-center gap-2 rounded-lg border p-4 text-[12.5px]">
                  <QrCode className="size-4" aria-hidden />
                  <span>
                    {!effectiveUpiId
                      ? "Set a UPI ID in Receipt settings to show payment QR."
                      : state.showUpiQr
                        ? "UPI QR will appear when amount is due."
                        : "Select UPI or Split payment at the counter to show QR."}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <footer className="text-muted-foreground flex items-center justify-between gap-3 border-t pt-2.5 text-[11px]">
        <span>Live customer display · Second screen or tablet</span>
        <div className="flex items-center gap-3">
          <span>{state.invoiceNo ? `Bill ${state.invoiceNo}` : "Ready"}</span>
          {locked ? (
            <button
              type="button"
              onPointerDown={startUnlockHold}
              onPointerUp={cancelUnlockHold}
              onPointerLeave={cancelUnlockHold}
              onPointerCancel={cancelUnlockHold}
              className={`border-border bg-surface inline-flex touch-none items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                unlockHolding
                  ? "border-primary bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LockOpen className="size-3" aria-hidden />
              {unlockHolding ? "Hold…" : "Hold 1.5s to unlock"}
            </button>
          ) : null}
        </div>
      </footer>
    </div>
  );
}
