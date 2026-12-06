import { AppError } from "@/lib/errors/app-error";
import { log } from "@/lib/logging/logger";

export async function runOperation<T>(
  operation: string,
  fn: (correlationId: string) => Promise<T>,
): Promise<T> {
  const correlationId = crypto.randomUUID();
  const startedAt = Date.now();

  try {
    const result = await fn(correlationId);
    log("info", "operation.completed", {
      operation,
      correlationId,
      durationMs: Date.now() - startedAt,
      outcome: "success",
    });
    return result;
  } catch (error) {
    const appError =
      error instanceof AppError
        ? error
        : new AppError("INTERNAL", "Something went wrong.", 500);
    appError.correlationId = correlationId;
    log("error", "operation.failed", {
      operation,
      correlationId,
      durationMs: Date.now() - startedAt,
      outcome: "error",
      code: appError.code,
    });
    throw appError;
  }
}
