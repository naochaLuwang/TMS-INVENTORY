import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors/app-error";
import { releaseOnlineHoldSchema } from "@/modules/integrations/online-hold-contract";
import { releaseOnlineHold } from "@/modules/integrations/online-hold";
import {
  integrationErrorResponse,
  isIntegrationAuthorized,
} from "@/modules/integrations/online-hold-http";

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!(await isIntegrationAuthorized(request, rawBody))) {
    return integrationErrorResponse(
      new AppError("UNAUTHENTICATED", "Unauthorized.", 401),
    );
  }

  let raw: unknown;
  try {
    raw = JSON.parse(rawBody);
  } catch {
    return integrationErrorResponse(
      new AppError("VALIDATION_FAILED", "Invalid JSON body.", 400),
    );
  }

  const parsed = releaseOnlineHoldSchema.safeParse(raw);
  if (!parsed.success) {
    return integrationErrorResponse(
      new AppError(
        "VALIDATION_FAILED",
        parsed.error.issues[0]?.message ?? "Invalid input.",
        400,
      ),
    );
  }

  try {
    const data = await releaseOnlineHold(parsed.data);
    return NextResponse.json({ data });
  } catch (error) {
    return integrationErrorResponse(error);
  }
}
