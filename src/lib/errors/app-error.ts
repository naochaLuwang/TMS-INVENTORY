export type ErrorCode =
  | "VALIDATION_FAILED"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "LOCATION_FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INSUFFICIENT_STOCK"
  | "BATCH_EXPIRED"
  | "INVALID_TRANSITION"
  | "IDEMPOTENCY_MISMATCH"
  | "HOLD_EXPIRED"
  | "STATION_LOCKED"
  | "RATE_LIMITED"
  | "INTERNAL";

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly httpStatus: number;
  correlationId?: string;

  constructor(code: ErrorCode, message: string, httpStatus = 400) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

const knownErrors: Record<string, { code: ErrorCode; message: string }> = {
  VALIDATION_FAILED: { code: "VALIDATION_FAILED", message: "Invalid input." },
  UNAUTHENTICATED: {
    code: "UNAUTHENTICATED",
    message: "Your session has expired. Sign in again.",
  },
  FORBIDDEN: {
    code: "FORBIDDEN",
    message: "You do not have permission for this action.",
  },
  LOCATION_FORBIDDEN: {
    code: "LOCATION_FORBIDDEN",
    message: "You do not have access to that location.",
  },
  NOT_FOUND: { code: "NOT_FOUND", message: "Not found." },
  CONFLICT: {
    code: "CONFLICT",
    message: "That action conflicts with existing data.",
  },
  INSUFFICIENT_STOCK: {
    code: "INSUFFICIENT_STOCK",
    message: "Not enough stock available.",
  },
  BATCH_EXPIRED: {
    code: "BATCH_EXPIRED",
    message: "That batch has expired and cannot be sold.",
  },
  BATCH_REQUIRED: {
    code: "VALIDATION_FAILED",
    message: "A batch is required for this product.",
  },
  INVALID_TRANSITION: {
    code: "INVALID_TRANSITION",
    message: "Invalid state transition.",
  },
  INVALID_STATE: { code: "CONFLICT", message: "Invalid state." },
  IDEMPOTENCY_MISMATCH: {
    code: "IDEMPOTENCY_MISMATCH",
    message: "This request was already submitted with different data.",
  },
  HOLD_EXPIRED: {
    code: "HOLD_EXPIRED",
    message: "This stock hold has expired.",
  },
  LOCATION_FROZEN: {
    code: "CONFLICT",
    message: "Stock is frozen at this location.",
  },
  APPEND_ONLY: {
    code: "CONFLICT",
    message: "That record cannot be changed.",
  },
  OVERRECEIPT: {
    code: "CONFLICT",
    message: "This receipt exceeds the ordered quantity.",
  },
  OVERRETURN: {
    code: "CONFLICT",
    message: "This return exceeds the accepted quantity.",
  },
  INVALID_RETURN: {
    code: "VALIDATION_FAILED",
    message: "Invalid return.",
  },
  INVALID_BATCH: {
    code: "VALIDATION_FAILED",
    message: "Invalid batch.",
  },
  NO_OPEN_SHIFT: {
    code: "CONFLICT",
    message: "Open a POS shift for this location first.",
  },
  STATION_LOCKED: {
    code: "STATION_LOCKED",
    message: "Unlock this POS station with its passcode.",
  },
};

export function fromDbError(
  error: {
    message?: string;
    code?: string;
  } | null,
): AppError {
  if (!error) {
    return new AppError("INTERNAL", "Something went wrong.", 500);
  }

  if (error.code === "23505") {
    return new AppError("CONFLICT", "That value already exists.");
  }

  const [rawCode, ...rest] = (error.message ?? "").split(":");
  const detail = rest.join(":").trim();
  const known = knownErrors[rawCode.trim()];

  if (known) {
    return new AppError(known.code, detail || known.message);
  }

  return new AppError("INTERNAL", "Something went wrong.", 500);
}

export function toActionError(error: unknown): {
  error: string;
  correlationId?: string;
} {
  if (error instanceof AppError) {
    return { error: error.message, correlationId: error.correlationId };
  }
  return { error: "Something went wrong." };
}
