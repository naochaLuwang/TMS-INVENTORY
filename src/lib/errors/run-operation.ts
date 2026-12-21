import { AppError } from "@/lib/errors/app-error";
import { log } from "@/lib/logging/logger";
import { requirePermission } from "@/lib/auth/session";

function permissionFor(operation: string): string | null {
  if (operation.startsWith("catalog.")) return "catalog.write";
  if (operation === "inventory.opening_balance") {
    return "inventory.opening_balance";
  }
  if (operation === "inventory.receipt") return "inventory.receive";
  if (operation === "inventory.transfer") return "inventory.transfer";
  if (operation === "inventory.adjustment.create") return "inventory.adjust";
  if (operation === "inventory.adjustment.transition") {
    return "inventory.adjust.approve";
  }
  if (operation === "inventory.count.approve") return "inventory.count.approve";
  if (operation.startsWith("inventory.count.")) return "inventory.count";
  if (operation.startsWith("inventory.quarantine.")) {
    return "inventory.quarantine";
  }
  if (operation === "locations.create") return "locations.write";
  if (operation.startsWith("procurement.supplier.")) return "procurement.write";
  if (operation.startsWith("procurement.requisition.")) {
    return "procurement.write";
  }
  if (operation.startsWith("procurement.purchase_order.")) {
    return "procurement.write";
  }
  if (operation.startsWith("procurement.goods_receipt.")) {
    return "procurement.receive";
  }
  if (operation.startsWith("procurement.purchase_invoice.")) {
    return "procurement.receive";
  }
  if (operation.startsWith("procurement.purchase_return.")) {
    return "procurement.return";
  }
  if (operation === "transfers.request") return "transfer.request";
  // Approve/reject and discrepancy handling depend on state; the RPC decides.
  if (operation === "transfers.transition") return null;
  if (operation === "transfers.receive") return "inventory.receive";
  // Close and discrepancy resolution accept receive at the destination too.
  if (operation === "transfers.close") return null;
  if (operation === "transfers.resolve_discrepancy") return null;
  if (operation.startsWith("transfers.")) return "inventory.transfer";
  if (operation.startsWith("replenishment.")) return "inventory.replenish";
  if (operation.startsWith("staff.")) return "admin.roles";
  if (operation.startsWith("admin.pos_station.")) return "admin.roles";
  if (operation.startsWith("pos.shift.")) return "pos.shift";
  if (operation === "pos.sale.complete") return "pos.sell";
  if (operation === "pos.sale.void") return "pos.void";
  if (operation === "pos.sale.return") return "pos.refund";
  if (operation === "pos.settings.update") return "pos.settings";
  return null;
}

export async function runOperation<T>(
  operation: string,
  fn: (correlationId: string) => Promise<T>,
): Promise<T> {
  const correlationId = crypto.randomUUID();
  const startedAt = Date.now();

  try {
    const permission = permissionFor(operation);
    if (permission) await requirePermission(permission);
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
