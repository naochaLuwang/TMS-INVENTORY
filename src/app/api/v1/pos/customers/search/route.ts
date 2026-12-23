import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { canAny, getViewer } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";
import { searchPosCustomers, type PosCustomer } from "@/modules/pos/server";

const PRELOAD_LIMIT = 2000;

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const viewer = await getViewer();
  if (!canAny(viewer, ["pos.read", "pos.sell"])) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const preload = searchParams.get("preload") === "1";

  if (preload) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("customers")
      .select("id, name, phone, email, member_code, gstin, source")
      .order("updated_at", { ascending: false })
      .limit(PRELOAD_LIMIT);

    if (error) {
      return NextResponse.json({ error: "INTERNAL" }, { status: 500 });
    }

    const rows: PosCustomer[] = (
      (data ?? []) as {
        id: string;
        name: string;
        phone: string | null;
        email?: string | null;
        member_code?: string | null;
        gstin: string | null;
        source?: string | null;
      }[]
    ).map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone,
      email: row.email ?? null,
      memberCode: row.member_code ?? null,
      gstin: row.gstin,
      source: row.source === "online" ? "online" : "pos",
    }));

    return NextResponse.json({
      rows,
      truncated: rows.length >= PRELOAD_LIMIT,
    });
  }

  const query = (searchParams.get("q") ?? "").trim();
  const locationId = searchParams.get("loc") ?? "";
  if (!query) {
    return NextResponse.json({ rows: [] });
  }

  const rows = await searchPosCustomers({ locationId, query });
  return NextResponse.json({ rows });
}
