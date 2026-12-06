import Link from "next/link";
import { listBalances, listMovements } from "@/modules/inventory/server";
import {
  formatDate,
  formatDateTime,
  formatLabel,
  formatMoney,
} from "@/lib/format";
import { buttonLinkClass } from "@/components/shared/form";

export default async function StockPage() {
  const [balances, movements] = await Promise.all([
    listBalances(),
    listMovements(),
  ]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Stock</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Balances and movements for your locations.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/stock/opening" className={buttonLinkClass}>
            Opening stock
          </Link>
          <Link href="/stock/receipt" className={buttonLinkClass}>
            Receive stock
          </Link>
          <Link href="/stock/adjustment" className={buttonLinkClass}>
            Adjust stock
          </Link>
        </div>
      </div>

      <section className="bg-surface rounded-md border">
        <div className="border-border border-b px-4 py-3">
          <h2 className="text-sm font-semibold">Balances</h2>
        </div>
        {balances.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-sm">
            No stock balances yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                  <th className="px-4 py-2 font-medium">SKU</th>
                  <th className="px-4 py-2 font-medium">Product</th>
                  <th className="px-4 py-2 font-medium">Location</th>
                  <th className="px-4 py-2 font-medium">Batch</th>
                  <th className="px-4 py-2 text-right font-medium">On hand</th>
                  <th className="px-4 py-2 text-right font-medium">Reserved</th>
                  <th className="px-4 py-2 text-right font-medium">Avg cost</th>
                  <th className="px-4 py-2 font-medium">Class</th>
                </tr>
              </thead>
              <tbody>
                {balances.map((balance) => (
                  <tr
                    key={balance.id}
                    className="border-border border-b last:border-0"
                  >
                    <td className="px-4 py-2.5 tabular-nums">{balance.sku}</td>
                    <td className="px-4 py-2.5">
                      {balance.productName}
                      <span className="text-muted-foreground">
                        {" "}
                        · {balance.variantName}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">{balance.locationCode}</td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {balance.batchNo ?? "—"}
                      {balance.expiryDate ? (
                        <span className="text-muted-foreground">
                          {" "}
                          · {formatDate(balance.expiryDate)}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {balance.onHand}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {balance.reserved}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {formatMoney(balance.avgUnitCost)}
                    </td>
                    <td className="text-muted-foreground px-4 py-2.5 capitalize">
                      {balance.classification}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="bg-surface rounded-md border">
        <div className="border-border border-b px-4 py-3">
          <h2 className="text-sm font-semibold">Recent movements</h2>
        </div>
        {movements.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-sm">
            No movements yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                  <th className="px-4 py-2 font-medium">When</th>
                  <th className="px-4 py-2 font-medium">Type</th>
                  <th className="px-4 py-2 font-medium">SKU</th>
                  <th className="px-4 py-2 font-medium">Location / transfer</th>
                  <th className="px-4 py-2 font-medium">Batch</th>
                  <th className="px-4 py-2 text-right font-medium">Qty</th>
                  <th className="px-4 py-2 font-medium">Reference</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((movement) => (
                  <tr
                    key={movement.id}
                    className="border-border border-b last:border-0"
                  >
                    <td className="text-muted-foreground px-4 py-2.5">
                      {formatDateTime(movement.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 capitalize">
                      {formatLabel(movement.movementType)}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">{movement.sku}</td>
                    <td className="px-4 py-2.5">
                      {movement.sourceLocationName
                        ? `${movement.sourceLocationName} → ${movement.destinationLocationName}`
                        : movement.locationName}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">
                      {movement.batchNo ?? "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {movement.signedQty > 0 ? "+" : ""}
                      {movement.signedQty}
                    </td>
                    <td className="text-muted-foreground px-4 py-2.5">
                      {movement.referenceNo ?? movement.reason ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
