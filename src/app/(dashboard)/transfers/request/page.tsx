import Link from "next/link";
import { hasPermission, requireUser } from "@/lib/auth/session";
import { listLocations } from "@/modules/locations/server";
import { listNetworkLocations } from "@/modules/transfers/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { RequestForm } from "./request-form";

export default async function RequestTransferPage() {
  await requireUser();

  if (!(await hasPermission("transfer.request"))) {
    return (
      <div className="mx-auto max-w-4xl space-y-5">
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

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <Link href="/transfers" className={backLinkClass}>
          ← Transfers
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Transfers"
            title="Request stock"
            subtitle="Ask another branch or warehouse for stock. A manager who controls the source approves it; stock only moves once the source dispatches."
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Request details"
          description="Pick the source, search what it holds, add quantities and say why it is needed."
        />
        {blocked ? (
          <EmptyState title="Not ready to request" description={blocked} />
        ) : (
          <div className="px-4 py-4 sm:px-5">
            <RequestForm sources={sources} destinations={destinations} />
          </div>
        )}
      </Panel>
    </div>
  );
}
