import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { pushOnlineStockFromAdmin } from "@/modules/integrations/online-stock-sync";

const bodySchema = z.object({
  externalOrderId: z.string().trim().min(1),
  lines: z.array(
    z.object({
      externalVariantId: z.string().trim().optional(),
      barcode: z.string().trim().optional(),
      qty: z.number().int().positive(),
    }),
  ),
});

function authorized(request: Request): boolean {
  const expected = process.env.TMS_INTEGRATION_SECRET;
  const provided = request.headers.get("x-tms-integration-secret") ?? "";
  if (!expected || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION_FAILED" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("system_reserve_online_delivery", {
    p_external_order_id: parsed.data.externalOrderId,
    p_lines: parsed.data.lines.map((l) => ({
      external_variant_id: l.externalVariantId ?? null,
      barcode: l.barcode ?? null,
      qty: l.qty,
    })),
    p_idempotency_key: `delivery-reserve:${parsed.data.externalOrderId}`,
  });

  if (error) {
    return NextResponse.json(
      { error: "RESERVE_FAILED", message: error.message },
      { status: 500 },
    );
  }

  const extIds = parsed.data.lines
    .map((l) => l.externalVariantId)
    .filter((id): id is string => Boolean(id));
  await pushOnlineStockFromAdmin(extIds);

  return NextResponse.json({ ok: true, result: data });
}
