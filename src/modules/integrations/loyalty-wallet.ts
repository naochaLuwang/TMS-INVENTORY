import "server-only";

import { createClient } from "@supabase/supabase-js";
import { AppError } from "@/lib/errors/app-error";

export type OnlineLoyaltyWalletBalance = {
  walletBalance: number;
  coinBalance: number;
  tier: string | null;
};

function websiteAdminClient() {
  const url = process.env.WEBSITE_SUPABASE_URL;
  const key = process.env.WEBSITE_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function requireWebsiteAdminClient() {
  const client = websiteAdminClient();
  if (!client) {
    throw new AppError(
      "INTERNAL",
      "The online store connection is not configured.",
      500,
    );
  }
  return client;
}

export async function fetchOnlineLoyaltyWalletBalance(
  externalCustomerId: string | null | undefined,
): Promise<OnlineLoyaltyWalletBalance | null> {
  const userId = externalCustomerId?.trim();
  if (!userId) return null;

  const supabase = websiteAdminClient();
  if (!supabase) return null;

  try {
    const [walletRes, coinRes] = await Promise.all([
      supabase
        .from("wallet_accounts")
        .select("balance")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("loyalty_points")
        .select("balance, tier")
        .eq("user_id", userId)
        .maybeSingle(),
    ]);

    const walletBalance = Number(
      (walletRes.data as { balance?: number | string } | null)?.balance ?? 0,
    );
    const coinRow = coinRes.data as {
      balance?: number | string;
      tier?: string | null;
    } | null;

    return {
      walletBalance: Number.isFinite(walletBalance) ? walletBalance : 0,
      coinBalance: Math.max(0, Math.floor(Number(coinRow?.balance ?? 0))),
      tier: coinRow?.tier ?? null,
    };
  } catch {
    return null;
  }
}

export async function verifyWalletBarcodeToken(code: string): Promise<{
  tokenId: string;
  code: string;
  userId: string;
  fullName: string | null;
  phone: string | null;
  walletBalance: number;
  coinBalance: number;
  expiresAt: string;
}> {
  const supabase = requireWebsiteAdminClient();
  const { data, error } = await supabase.rpc("verify_wallet_pos_token", {
    p_code: code.trim().toUpperCase(),
  });
  if (error || !data) {
    throw new AppError(
      "VALIDATION_FAILED",
      error?.message || "Invalid or expired wallet barcode.",
      400,
    );
  }
  const row = data as {
    token_id: string;
    code: string;
    user_id: string;
    full_name: string | null;
    phone: string | null;
    wallet_balance: number | string;
    coin_balance: number | string;
    expires_at: string;
  };
  return {
    tokenId: String(row.token_id),
    code: String(row.code),
    userId: String(row.user_id),
    fullName: row.full_name,
    phone: row.phone,
    walletBalance: Number(row.wallet_balance ?? 0),
    coinBalance: Math.max(0, Math.floor(Number(row.coin_balance ?? 0))),
    expiresAt: String(row.expires_at),
  };
}

export async function verifyLoyaltyPosPin(
  externalCustomerId: string,
  pin: string,
): Promise<{ verificationId: string; expiresAt: string }> {
  const supabase = requireWebsiteAdminClient();
  const { data, error } = await supabase.rpc("verify_loyalty_pos_pin", {
    p_user_id: externalCustomerId,
    p_pin: pin.trim(),
  });
  if (error || !data) {
    throw new AppError(
      "VALIDATION_FAILED",
      error?.message || "Invalid MCoins PIN.",
      400,
    );
  }
  const row = data as { verification_id: string; expires_at: string };
  return {
    verificationId: String(row.verification_id),
    expiresAt: String(row.expires_at),
  };
}

export async function debitOnlineWalletForPosSale(input: {
  externalCustomerId: string;
  amount: number;
  saleId: string;
  note: string;
  tokenId?: string;
}) {
  const supabase = requireWebsiteAdminClient();
  const { error } = await supabase.rpc("pos_debit_wallet_for_sale", {
    p_user_id: input.externalCustomerId,
    p_amount: Number(input.amount.toFixed(2)),
    p_sale_id: input.saleId,
    p_note: input.note,
    p_token_id: input.tokenId ?? null,
  });
  if (error) {
    throw new AppError("CONFLICT", error.message, 409);
  }
}

export async function redeemOnlineCoinsForPosSale(input: {
  externalCustomerId: string;
  amount: number;
  saleId: string;
  note: string;
  verificationId?: string;
}) {
  const supabase = requireWebsiteAdminClient();
  const coins = Math.floor(input.amount);
  if (coins <= 0) return;

  const { error } = await supabase.rpc("pos_redeem_coins_for_sale", {
    p_user_id: input.externalCustomerId,
    p_amount: coins,
    p_sale_id: input.saleId,
    p_note: input.note,
    p_verification_id: input.verificationId ?? null,
  });
  if (error) {
    throw new AppError("CONFLICT", error.message, 409);
  }
}

export async function creditOnlineWalletForPosReturn(input: {
  externalCustomerId: string;
  amount: number;
  returnId: string;
  note: string;
}) {
  const supabase = requireWebsiteAdminClient();
  const { error } = await supabase.rpc("_credit_wallet_for_refund", {
    p_user_id: input.externalCustomerId,
    p_source: "order_refund",
    p_amount: Number(input.amount.toFixed(2)),
    p_reference_type: "pos_return",
    p_reference_id: input.returnId,
    p_note: input.note,
    p_actor: null,
  });
  if (error) {
    throw new AppError("CONFLICT", error.message, 409);
  }
}

export async function creditOnlineWalletForPosVoid(input: {
  externalCustomerId: string;
  amount: number;
  saleId: string;
  note: string;
}) {
  const supabase = requireWebsiteAdminClient();
  const { error } = await supabase.rpc("_credit_wallet_for_refund", {
    p_user_id: input.externalCustomerId,
    p_source: "order_refund",
    p_amount: Number(input.amount.toFixed(2)),
    p_reference_type: "pos_void",
    p_reference_id: input.saleId,
    p_note: input.note,
    p_actor: null,
  });
  if (error) {
    throw new AppError("CONFLICT", error.message, 409);
  }
}

export async function upsertPosStorePurchaseToOnline(input: {
  id: string;
  userId: string;
  saleNo: string;
  locationName: string;
  status: "completed" | "voided";
  grandTotal: number;
  paidTotal: number;
  dueTotal: number;
  returnedTotal: number;
  tenders: { method: string; amount: number }[];
  items: {
    sku: string | null;
    productName: string;
    variantName: string | null;
    qty: number;
    unitPrice: number;
    lineTotal: number;
  }[];
  purchasedAt: string;
}) {
  const supabase = websiteAdminClient();
  if (!supabase) return;

  try {
    await supabase.from("pos_store_purchases").upsert(
      {
        id: input.id,
        user_id: input.userId,
        sale_no: input.saleNo,
        location_name: input.locationName,
        status: input.status,
        grand_total: Number(input.grandTotal.toFixed(2)),
        paid_total: Number(input.paidTotal.toFixed(2)),
        due_total: Number(input.dueTotal.toFixed(2)),
        returned_total: Number(input.returnedTotal.toFixed(2)),
        tenders: input.tenders.map((t) => ({
          method: t.method,
          amount: Number(t.amount.toFixed(2)),
        })),
        items: input.items.map((item) => ({
          sku: item.sku,
          product_name: item.productName,
          variant_name: item.variantName,
          qty: item.qty,
          unit_price: Number(item.unitPrice.toFixed(2)),
          line_total: Number(item.lineTotal.toFixed(2)),
        })),
        purchased_at: input.purchasedAt,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
  } catch {
    // Non-fatal: POS sale already committed in TMS.
  }
}
