"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireCapability } from "@/lib/auth/viewer";
import { requireAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { firstIssue } from "@/lib/validation/common";
import { toActionError } from "@/lib/errors/app-error";
import { parsePrintFormat } from "@/lib/pos-print";
import { safePushOnlineStock } from "@/modules/integrations/online-stock-sync";
import {
  closePosShift,
  completeSale,
  createAdminGiftCard,
  createAdminPosCoupon,
  createAdminPosPromo,
  createAdminPosStation,
  createAdminSalesAssociate,
  createPosCustomer,
  createSaleReturn,
  findPosCustomerByMemberCode,
  getPosCustomerDetail,
  lockPosStation,
  mergePosCustomers,
  openPosShift,
  recordCashMovement,
  savePosSettings,
  searchPosCustomers,
  syncOnlineCustomersToPos,
  unlockPosStation,
  updateAdminPosCoupon,
  updateAdminPosPromo,
  updateAdminPosStation,
  updateAdminSalesAssociate,
  updatePosCustomer,
  validatePosCoupon,
  validatePosGiftCard,
  verifyPosMcoinsPin,
  verifyPosWalletBarcode,
  verifySalesAssociatePin,
  voidSale,
  type PosCustomer,
  type PosCustomerDetail,
  type ValidatedPosCoupon,
} from "./server";
import {
  clearPosStationCookie,
  getPosStationToken,
  setPosStationCookie,
} from "./station-session";
import {
  cashMovementSchema,
  closeShiftSchema,
  completeSaleSchema,
  createGiftCardSchema,
  createPosCouponSchema,
  createPosPromoSchema,
  createSalesAssociateSchema,
  createStationSchema,
  customerSearchSchema,
  openShiftSchema,
  posSettingsSchema,
  returnSaleSchema,
  unlockStationSchema,
  updatePosCouponSchema,
  updatePosPromoSchema,
  updateSalesAssociateSchema,
  updateStationSchema,
  validatePosCouponSchema,
  verifySalesAssociatePinSchema,
  voidSaleSchema,
} from "./schemas";

export type FormState = {
  ok?: boolean;
  error?: string;
  correlationId?: string;
};

export async function searchCustomersAction(input: {
  locationId: string;
  query?: string;
}) {
  const parsed = customerSearchSchema.safeParse(input);
  if (!parsed.success) return { rows: [] };

  try {
    return { rows: await searchPosCustomers(parsed.data) };
  } catch (error) {
    return { rows: [], error: toActionError(error).error };
  }
}

function parse(formData: FormData): Record<string, unknown> {
  const raw: Record<string, unknown> = Object.fromEntries(formData);
  for (const key of ["lines", "tenders"]) {
    if (typeof raw[key] === "string") {
      try {
        raw[key] = JSON.parse(raw[key]);
      } catch {
        raw[key] = [];
      }
    }
  }
  return raw;
}

function refreshShift() {
  revalidatePath("/pos");
  revalidatePath("/pos/shift");
}

const STATION_PATHS = new Set(["/pos", "/pos/shift", "/pos/sales/new"]);

function stationPath(value: unknown) {
  return typeof value === "string" && STATION_PATHS.has(value) ? value : "/pos";
}

export async function unlockStationAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = unlockStationSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let result: Awaited<ReturnType<typeof unlockPosStation>>;
  try {
    result = await unlockPosStation({
      stationId: parsed.data.stationId,
      passcode: parsed.data.passcode,
    });
  } catch (error) {
    return toActionError(error);
  }
  if (!result.ok) return { error: "Wrong passcode. Try again." };

  await setPosStationCookie(result.token);
  revalidatePath("/pos", "layout");
  const path = stationPath(parsed.data.redirectTo);
  const location = result.locationId
    ? `?loc=${encodeURIComponent(result.locationId)}`
    : "";
  redirect(`${path}${location}`);
}

export async function lockStationAction(formData: FormData) {
  const path = stationPath(formData.get("next"));
  const rawLocation = formData.get("loc");
  const location =
    typeof rawLocation === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      rawLocation,
    )
      ? rawLocation
      : null;

  const token = await getPosStationToken();
  if (token) {
    try {
      await lockPosStation(token);
    } catch {
      // Still clear this browser's station cookie if server revocation fails.
    }
  }
  await clearPosStationCookie();
  revalidatePath("/pos", "layout");
  redirect(location ? `${path}?loc=${location}` : path);
}

export async function createStationAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = createStationSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await createAdminPosStation(parsed.data);
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/admin/stations");
  redirect("/admin/stations");
}

export async function updateStationAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = updateStationSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await updateAdminPosStation(parsed.data);
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/admin/stations");
  revalidatePath("/pos", "layout");
  redirect("/admin/stations");
}

export async function createSalesAssociateAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = createSalesAssociateSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await createAdminSalesAssociate(parsed.data);
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/admin/associates");
  revalidatePath("/pos", "layout");
  redirect("/admin/associates");
}

export async function updateSalesAssociateAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = updateSalesAssociateSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await updateAdminSalesAssociate(parsed.data);
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/admin/associates");
  revalidatePath("/pos", "layout");
  redirect("/admin/associates");
}

export async function verifySalesAssociatePinAction(input: {
  locationId: string;
  pin: string;
}) {
  await requireCapability("pos.read");
  const parsed = verifySalesAssociatePinSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    const associate = await verifySalesAssociatePin(parsed.data);
    return { associate };
  } catch (error) {
    return toActionError(error);
  }
}

export async function createPosCouponAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = createPosCouponSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await createAdminPosCoupon(parsed.data);
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/admin/coupons");
  revalidatePath("/pos", "layout");
  redirect("/admin/coupons");
}

export async function updatePosCouponAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = updatePosCouponSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await updateAdminPosCoupon(parsed.data);
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/admin/coupons");
  revalidatePath("/pos", "layout");
  redirect("/admin/coupons");
}

export async function validatePosCouponAction(input: {
  locationId: string;
  code: string;
  subtotal: number;
}): Promise<
  { ok: true; coupon: ValidatedPosCoupon } | { ok: false; error: string }
> {
  const parsed = validatePosCouponSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }
  try {
    const coupon = await validatePosCoupon(parsed.data);
    return { ok: true, coupon };
  } catch (error) {
    const err = toActionError(error);
    return { ok: false, error: err.error ?? "Invalid coupon." };
  }
}

export async function openShiftAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = openShiftSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let locationId: string;
  try {
    const result = await openPosShift(parsed.data, crypto.randomUUID());
    locationId = result.location_id;
  } catch (error) {
    return toActionError(error);
  }

  refreshShift();
  redirect(`/pos?loc=${locationId}`);
}

export async function cashMovementAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = cashMovementSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await recordCashMovement(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  refreshShift();
  return {};
}

export async function closeShiftAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = closeShiftSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await closePosShift(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  refreshShift();
  redirect(`/pos/shift/${parsed.data.shiftId}`);
}

export async function completeSaleAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = completeSaleSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  let saleId: string;
  try {
    const result = await completeSale(parsed.data, crypto.randomUUID());
    saleId = result.sale_id;
  } catch (error) {
    return toActionError(error);
  }

  await safePushOnlineStock(parsed.data.lines.map((l) => l.variantId));

  revalidatePath("/pos");
  revalidatePath("/pos/sales");
  revalidatePath("/pos/shift");
  const afterComplete = formData.get("afterComplete");
  if (afterComplete === "print") {
    const format = parsePrintFormat(
      typeof formData.get("printFormat") === "string"
        ? (formData.get("printFormat") as string)
        : undefined,
    );
    redirect(`/pos/sales/${saleId}?paid=1&autoprint=${format}`);
  }
  redirect(`/pos/sales/${saleId}?paid=1`);
}

export async function syncOfflineSaleAction(input: {
  idempotencyKey: string;
  formEntries: Record<string, string>;
}): Promise<{ ok: boolean; saleId?: string; error?: string }> {
  const formData = new FormData();
  for (const [key, value] of Object.entries(input.formEntries)) {
    formData.set(key, value);
  }
  const parsed = completeSaleSchema.safeParse(parse(formData));
  if (!parsed.success) {
    return { ok: false, error: firstIssue(parsed.error) };
  }

  try {
    const result = await completeSale(parsed.data, input.idempotencyKey);
    await safePushOnlineStock(parsed.data.lines.map((l) => l.variantId));
    revalidatePath("/pos");
    revalidatePath("/pos/sales");
    revalidatePath("/pos/shift");
    return { ok: true, saleId: result.sale_id };
  } catch (error) {
    return { ok: false, error: toActionError(error).error };
  }
}

export async function voidSaleAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = voidSaleSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await voidSale(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  await safePushOnlineStock();

  revalidatePath("/pos");
  revalidatePath("/pos/sales");
  revalidatePath("/pos/shift");
  revalidatePath(`/pos/sales/${parsed.data.saleId}`);
  return {};
}

export async function returnSaleAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = returnSaleSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await createSaleReturn(parsed.data, crypto.randomUUID());
  } catch (error) {
    return toActionError(error);
  }

  await safePushOnlineStock();

  revalidatePath("/pos");
  revalidatePath("/pos/sales");
  revalidatePath("/pos/shift");
  revalidatePath(`/pos/sales/${parsed.data.saleId}`);
  return {};
}

export async function savePosSettingsAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = posSettingsSchema.safeParse(parse(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await savePosSettings(parsed.data);
  } catch (error) {
    return toActionError(error);
  }

  revalidatePath("/pos");
  revalidatePath("/pos/settings");
  return { ok: true };
}

export async function syncOnlineCustomersAction(): Promise<{
  ok: boolean;
  inserted?: number;
  updated?: number;
  error?: string;
}> {
  try {
    const result = await syncOnlineCustomersToPos();
    revalidatePath("/pos/customers");
    revalidatePath("/pos");
    return { ok: true, ...result };
  } catch (error) {
    const err = toActionError(error);
    return { ok: false, error: err.error ?? "Sync failed." };
  }
}

export async function getCustomerHistoryAction(customerId: string): Promise<{
  ok: boolean;
  customer?: PosCustomerDetail;
  error?: string;
}> {
  try {
    await requireCapability("pos.read");
    const customer = await getPosCustomerDetail(customerId);
    if (!customer) {
      return { ok: false, error: "Customer not found." };
    }
    // Never expose MWallet or MCoins balances before barcode/PIN verification.
    return {
      ok: true,
      customer: {
        ...customer,
        loyaltyWallet: null,
      },
    };
  } catch (error) {
    const err = toActionError(error);
    return {
      ok: false,
      error: err.error ?? "Could not load customer history.",
    };
  }
}

export async function createPosCustomerAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState & { customerId?: string }> {
  const name = String(formData.get("name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const gstin = String(formData.get("gstin") ?? "").trim();

  if (!name) {
    return { error: "Customer name is required." };
  }

  try {
    const created = await createPosCustomer({ name, phone, email, gstin });
    revalidatePath("/pos/customers");
    revalidatePath("/pos");
    return { ok: true, customerId: created.id };
  } catch (error) {
    return toActionError(error);
  }
}

export async function verifyWalletBarcodeAction(code: string): Promise<{
  ok: boolean;
  customer?: PosCustomer;
  tokenId?: string;
  code?: string;
  expiresAt?: string;
  walletBalance?: number;
  error?: string;
}> {
  try {
    await requireCapability("pos.sell");
    const result = await verifyPosWalletBarcode(code);
    return {
      ok: true,
      customer: result.customer,
      tokenId: result.tokenId,
      code: result.code,
      expiresAt: result.expiresAt,
      walletBalance: result.loyaltyWallet.walletBalance,
    };
  } catch (error) {
    const err = toActionError(error);
    return { ok: false, error: err.error ?? "Invalid wallet barcode." };
  }
}

export async function verifyMcoinsPinAction(input: {
  customerId: string;
  pin: string;
}): Promise<{
  ok: boolean;
  verificationId?: string;
  expiresAt?: string;
  coinBalance?: number;
  error?: string;
}> {
  try {
    await requireCapability("pos.sell");
    const result = await verifyPosMcoinsPin(input.customerId, input.pin);
    return { ok: true, ...result };
  } catch (error) {
    const err = toActionError(error);
    return { ok: false, error: err.error ?? "Invalid MCoins PIN." };
  }
}

export async function updatePosCustomerAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const customerId = String(formData.get("customerId") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const gstin = String(formData.get("gstin") ?? "").trim();

  if (!customerId || !name) {
    return { error: "Customer name is required." };
  }

  try {
    await updatePosCustomer({ customerId, name, phone, email, gstin });
    revalidatePath(`/pos/customers/${customerId}`);
    revalidatePath("/pos/customers");
    revalidatePath("/pos");
    return { ok: true };
  } catch (error) {
    return toActionError(error);
  }
}

export async function mergePosCustomersAction(input: {
  primaryId: string;
  duplicateId: string;
}): Promise<{ ok: boolean; movedSales?: number; error?: string }> {
  try {
    const result = await mergePosCustomers(input);
    revalidatePath("/pos/customers");
    revalidatePath(`/pos/customers/${input.primaryId}`);
    revalidatePath("/pos");
    return { ok: true, movedSales: result.movedSales };
  } catch (error) {
    const err = toActionError(error);
    return { ok: false, error: err.error ?? "Could not merge customers." };
  }
}

export async function lookupCustomerByMemberCodeAction(code: string): Promise<{
  ok: boolean;
  customer?: PosCustomer;
  error?: string;
}> {
  try {
    await requireCapability("pos.read");
    const customer = await findPosCustomerByMemberCode(code);
    if (!customer) {
      return {
        ok: false,
        error: `No customer found with Member ID ${code.trim().toUpperCase()}.`,
      };
    }
    return { ok: true, customer };
  } catch (error) {
    const err = toActionError(error);
    return { ok: false, error: err.error ?? "Lookup failed." };
  }
}

export async function adminUpdateSaleAction(input: {
  saleId: string;
  salesAssociateId: string | null;
  customerName: string;
  customerPhone: string;
  customerGstin: string;
  notes: string;
  tenders?: {
    method: "cash" | "upi" | "card";
    amount: number;
    reference: string;
  }[];
  reason: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireAdmin();
    if (!input.reason || input.reason.trim().length < 3) {
      return { ok: false, error: "Give an edit reason (min 3 characters)." };
    }
    const supabase = await createClient();
    const { error } = await supabase.rpc(
      "admin_update_sale" as never,
      {
        p_sale_id: input.saleId,
        p_sales_associate_id: input.salesAssociateId || null,
        p_customer_name: input.customerName.trim() || null,
        p_customer_phone: input.customerPhone.trim() || null,
        p_customer_gstin: input.customerGstin.trim().toUpperCase() || null,
        p_notes: input.notes.trim() || null,
        p_tenders: input.tenders ?? null,
        p_reason: input.reason.trim(),
      } as never,
    );
    if (error) {
      const err = toActionError(error);
      return { ok: false, error: err.error ?? "Could not update sale." };
    }
    revalidatePath(`/pos/sales/${input.saleId}`);
    revalidatePath("/pos/sales");
    revalidatePath("/pos/shift");
    return { ok: true };
  } catch (error) {
    const err = toActionError(error);
    return { ok: false, error: err.error ?? "Could not update sale." };
  }
}

export async function createPosPromoAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = createPosPromoSchema.safeParse(parse(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid promo." };
  }
  try {
    await createAdminPosPromo(parsed.data);
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath("/admin/promos");
  revalidatePath("/pos");
  redirect("/admin/promos");
}

export async function updatePosPromoAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = updatePosPromoSchema.safeParse(parse(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid promo." };
  }
  try {
    await updateAdminPosPromo(parsed.data);
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath("/admin/promos");
  revalidatePath("/pos");
  redirect("/admin/promos");
}

export async function createGiftCardAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = createGiftCardSchema.safeParse(parse(formData));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid gift card." };
  }
  try {
    await createAdminGiftCard(parsed.data);
  } catch (error) {
    return toActionError(error);
  }
  revalidatePath("/admin/gift-cards");
  return { ok: true };
}

export async function validatePosGiftCardAction(code: string): Promise<
  | {
      ok: true;
      giftCard: {
        id: string;
        code: string;
        balance: number;
        issuedToName: string | null;
      };
    }
  | { ok: false; error: string }
> {
  try {
    await requireCapability("pos.sell");
    const giftCard = await validatePosGiftCard(code);
    return { ok: true, giftCard };
  } catch (error) {
    const err = toActionError(error);
    return { ok: false, error: err.error ?? "Invalid gift card." };
  }
}
