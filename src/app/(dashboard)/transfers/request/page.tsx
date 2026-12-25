import Link from "next/link";
import { hasPermission, requireUser } from "@/lib/auth/session";
import { listLocations } from "@/modules/locations/server";
import {
  listNetworkLocations,
  listTransferRequestCandidates,
  type TransferRequestCandidatePage,
} from "@/modules/transfers/server";
import { TRANSFER_REQUEST_CANDIDATE_PAGE_SIZE } from "@/modules/transfers/schemas";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { RequestForm } from "./request-form";

export default async function RequestTransferPage() {
  await requireUser();

  if (!(await hasPermission("transfer.request"))) {
    return (
      <div className="mx-auto max-w-6xl space-y-5">
        <Link href="/transfers" className={backLinkClass}>
          ← Transfers
        </Link>
        <Panel>
          <EmptyState
            title="No access to request stock"
            description="Your role cannot raise inter-branch transfer requests."
          />
        </Panel>
      </div>
    );
  }

  const [sources, ownLocations] = await Promise.all([
    listNetworkLocations(),
    listLocations(),
  ]);
  const destinations = ownLocations
    .filter(
      (location) =>
        !location.is_system &&
        (location.type === "branch" || location.type === "warehouse"),
    )
    .map((location) => ({
      id: location.id,
      code: location.code,
      name: location.name,
      type: location.type,
    }));

  const blocked =
    sources.length === 0
      ? "No branch or warehouse can supply stock yet."
      : destinations.length === 0
        ? "You are not assigned to a branch or warehouse that can receive stock."
        : null;

  let initialCandidates: TransferRequestCandidatePage | null = null;
  const destination = destinations[0];
  if (!blocked && destination) {
    initialCandidates = await listTransferRequestCandidates({
      destinationLocationId: destination.id,
      query: "",
      outOfStockOnly: true,
      limit: TRANSFER_REQUEST_CANDIDATE_PAGE_SIZE,
      offset: 0,
    });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <Link href="/transfers" className={backLinkClass}>
          ← Transfers
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Transfers"
            title="Request stock"
            subtitle="Ask another branch or warehouse for stock. The source manager approves it before dispatch."
          />
        </div>
      </div>

      {blocked ? (
        <Panel>
          <EmptyState title="Not ready to request" description={blocked} />
        </Panel>
      ) : initialCandidates ? (
        <RequestForm
          sources={sources}
          destinations={destinations}
          initialCandidates={initialCandidates}
        />
      ) : null}
    </div>
  );
}
