import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { canAny, getViewer } from "@/lib/auth/viewer";
import { searchVariantOptions } from "@/modules/procurement/server";

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const viewer = await getViewer();
  if (!canAny(viewer, ["procurement.read", "procurement.receive"])) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const query = request.nextUrl.searchParams.get("q") ?? "";
  if (query.trim().length < 2) {
    return NextResponse.json(
      { data: [] },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const data = await searchVariantOptions(query, 25);
    return NextResponse.json(
      { data },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "INTERNAL" }, { status: 500 });
  }
}
