import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { runOutboxWorker } from "@/modules/integrations/outbox-worker";

function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  const authHeader = request.headers.get("authorization") ?? "";
  const bearer = authHeader.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : "";
  const headerSecret = request.headers.get("x-cron-secret") ?? "";
  const provided = bearer || headerSecret;
  if (!provided) return false;

  const a = Buffer.from(secret);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handleWorker(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const result = await runOutboxWorker(50);
    return NextResponse.json({ ok: true, result });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Outbox worker failed";
    return NextResponse.json(
      { error: "WORKER_FAILED", message },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  return handleWorker(request);
}

export async function GET(request: Request) {
  return handleWorker(request);
}
