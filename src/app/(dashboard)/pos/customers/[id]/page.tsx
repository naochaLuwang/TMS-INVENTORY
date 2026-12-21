import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requireCapability } from "@/lib/auth/viewer";
import { getPosCustomerDetail } from "@/modules/pos/server";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { backLinkClass, secondaryLinkClass } from "@/components/shared/form";
import { CustomerHistoryTabs } from "./history-tabs";
import { EditCustomerButton } from "./edit-customer-button";

export default async function PosCustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await requireCapability("pos.read");
  const isAdmin = can(viewer, "admin.roles");
  const { id } = await params;
  const customer = await getPosCustomerDetail(id);
  if (!customer) notFound();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link href="/pos/customers" className={backLinkClass}>
          ← Customers
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Customer"
            title={customer.name}
            subtitle={customer.phone ?? "No phone recorded"}
            meta={
              <>
                {customer.source === "online" ? (
                  <span className="bg-info-soft text-info rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-[0.06em] uppercase">
                    Online
                  </span>
                ) : null}
                {customer.memberCode ? (
                  <span className="border-border bg-surface-muted rounded border px-1.5 py-0.5 font-mono text-[10.5px] font-semibold">
                    {customer.memberCode}
                  </span>
                ) : null}
                {customer.email ? <span>{customer.email}</span> : null}
                {customer.gstin ? (
                  <span className="font-mono">GSTIN {customer.gstin}</span>
                ) : null}
                <span>Added {formatDateTime(customer.createdAt)}</span>
              </>
            }
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <EditCustomerButton
                  customer={{
                    id: customer.id,
                    name: customer.name,
                    phone: customer.phone,
                    email: customer.email,
                    gstin: customer.gstin,
                  }}
                />
                <Link href="/pos" className={secondaryLinkClass}>
                  New sale
                </Link>
              </div>
            }
          />
        </div>
      </div>

      <StatGrid>
        <Stat
          label="In-store spend"
          value={formatMoney(customer.totalSpend)}
          hint={`${customer.billCount.toLocaleString("en-IN")} completed bill${customer.billCount === 1 ? "" : "s"}`}
        />
        <Stat
          label="Online spend"
          value={formatMoney(customer.onlineSpend)}
          hint={`${customer.onlineOrderCount.toLocaleString("en-IN")} online order${customer.onlineOrderCount === 1 ? "" : "s"}`}
        />
        <Stat
          label="Combined lifetime"
          value={formatMoney(customer.totalSpend + customer.onlineSpend)}
        />
        <Stat
          label="Open due"
          value={formatMoney(customer.dueTotal)}
          tone={customer.dueTotal > 0 ? "warning" : "default"}
        />
        {isAdmin && customer.loyaltyWallet ? (
          <>
            <Stat
              label="MWallet balance"
              value={formatMoney(customer.loyaltyWallet.walletBalance)}
              hint="Online store wallet"
            />
            <Stat
              label="MCoins"
              value={customer.loyaltyWallet.coinBalance.toLocaleString("en-IN")}
              hint={`Worth ${formatMoney(customer.loyaltyWallet.coinBalance)}${customer.loyaltyWallet.tier ? ` · ${customer.loyaltyWallet.tier}` : ""}`}
            />
          </>
        ) : null}
      </StatGrid>

      {customer.readyPickupOrders.length > 0 ? (
        <div className="border-info/30 bg-info-soft/50 rounded-md border px-4 py-3 text-[13px]">
          <p className="text-info font-semibold">
            {customer.readyPickupOrders.length} online store pickup order
            {customer.readyPickupOrders.length === 1 ? "" : "s"} ready
          </p>
          <div className="mt-1 flex flex-wrap gap-3">
            {customer.readyPickupOrders.map((order) => (
              <Link
                key={order.id}
                href={`/online-orders/${order.id}`}
                className="font-mono text-[12px] underline"
              >
                Order #{order.id.slice(0, 8)} · {formatMoney(order.total)} (
                {order.status.replaceAll("_", " ")})
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      {customer.topItems.length > 0 ? (
        <Panel>
          <PanelHeader
            title="Recently & frequently bought"
            description="Top products across in-store bills and online orders."
          />
          <ul className="divide-border divide-y">
            {customer.topItems.map((item) => (
              <li
                key={item.key}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium">
                    {item.name}
                    {item.variantTitle ? ` · ${item.variantTitle}` : ""}
                  </p>
                  <p className="text-muted-foreground text-[11.5px]">
                    {item.sku ? `${item.sku} · ` : ""}
                    Last bought {formatDateTime(item.lastPurchasedAt)}
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-[13px] font-semibold">
                    {item.totalQty} bought
                  </p>
                  <p className="text-muted-foreground text-[11px]">
                    {item.storeQty > 0 && item.onlineQty > 0
                      ? `${item.storeQty} store · ${item.onlineQty} online`
                      : item.onlineQty > 0
                        ? `${item.onlineQty} online`
                        : `${item.storeQty} store`}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <Panel>
        <PanelHeader
          title="Purchase history"
          description={`${customer.sales.length} store bill${customer.sales.length === 1 ? "" : "s"} · ${customer.onlineOrders.length} online order${customer.onlineOrders.length === 1 ? "" : "s"}.`}
        />
        <CustomerHistoryTabs
          sales={customer.sales}
          onlineOrders={customer.onlineOrders}
        />
      </Panel>
    </div>
  );
}
