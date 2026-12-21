"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { firstIssue } from "@/lib/validation/common";
import { toActionError } from "@/lib/errors/app-error";
import { parsePrintFormat } from "@/lib/pos-print";
import {
  closePosShift,
  completeSale,
  createAdminPosStation,
  createAdminSalesAssociate,
  createSaleReturn,
  lockPosStation,
  openPosShift,
  recordCashMovement,
  savePosSettings,
  searchPosCustomers,
  unlockPosStation,
  updateAdminPosStation,
  updateAdminSalesAssociate,
  voidSale,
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
  createSalesAssociateSchema,
  createStationSchema,
  customerSearchSchema,
  openShiftSchema,
  posSettingsSchema,
  returnSaleSchema,
  unlockStationSchema,
  updateSalesAssociateSchema,
  updateStationSchema,
  voidSaleSchema,
} from "./schemas";

export type FormState = { error?: string; correlationId?: string };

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
    redirect(`/pos/sales/${saleId}?autoprint=${format}`);
  }
  redirect(`/pos/sales/${saleId}`);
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
  return {};
}
