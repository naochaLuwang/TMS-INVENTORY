import { requireAdmin } from "@/lib/auth/session";
import { listAdminGiftCards, type PosGiftCardRow } from "@/modules/pos/server";
import { formatDate, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { GiftCardForm } from "./gift-card-form";

const columns: Column<PosGiftCardRow>[] = [
  {
    key: "code",
    header: "Code",
    primary: true,
    cell: (r) => <span className="font-mono font-semibold">{r.code}</span>,
  },
  {
    key: "recipient",
    header: "Issued to",
    cell: (r) =>
      r.issuedToName || r.issuedToPhone ? (
        <span>
          {r.issuedToName ?? "—"}
          {r.issuedToPhone ? ` · ${r.issuedToPhone}` : ""}
        </span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    key: "initial",
    header: "Initial",
    align: "right",
    cell: (r) => formatMoney(r.initialAmount),
  },
  {
    key: "balance",
    header: "Balance",
    align: "right",
    cell: (r) => (
      <span className="font-semibold">{formatMoney(r.balance)}</span>
    ),
  },
  {
    key: "expires",
    header: "Expires",
    cell: (r) => (r.expiresAt ? formatDate(r.expiresAt) : "No expiry"),
  },
  {
    key: "status",
    header: "Status",
    cell: (r) => (
      <StatusBadge
        status={r.isActive && r.balance > 0 ? "active" : "inactive"}
      />
    ),
  },
];

export default async function AdminGiftCardsPage() {
  await requireAdmin();
  const cards = await listAdminGiftCards();

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Admin"
        title="Gift cards"
        subtitle="Issue and track store credit / gift vouchers redeemable at POS."
        meta={<span>{cards.length} card(s)</span>}
      />

      <Panel>
        <PanelHeader title="Issue new gift card" />
        <div className="border-border border-t px-4 py-4 sm:px-5">
          <GiftCardForm />
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Issued gift cards" />
        {cards.length === 0 ? (
          <EmptyState
            title="No gift cards issued yet"
            description="Issue a gift card above to generate a redeemable code for POS."
          />
        ) : (
          <DataTable
            columns={columns}
            rows={cards}
            getKey={(r) => r.id}
            emptyTitle="No gift cards issued yet"
          />
        )}
      </Panel>
    </div>
  );
}
