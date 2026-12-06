import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { listLocations } from "@/modules/locations/server";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  try {
    const data = await listLocations();
    return NextResponse.json({ data });
  } catch {
    return NextResponse.json({ error: "INTERNAL" }, { status: 500 });
  }
}
