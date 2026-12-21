import { listMyNotifications } from "@/modules/notifications/server";
import { markAllNotificationsReadAction } from "@/modules/notifications/actions";
import { buttonClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { NotificationsInbox } from "./notifications-inbox";

export default async function NotificationsPage() {
  const notifications = await listMyNotifications();
  const unread = notifications.filter((row) => row.readAt === null);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        subtitle="Role- and location-scoped alerts across inventory, transfers, procurement, POS and online orders."
        actions={
          unread.length > 0 ? (
            <form action={markAllNotificationsReadAction}>
              <button type="submit" className={buttonClass}>
                Mark all read
              </button>
            </form>
          ) : null
        }
      />

      <Panel>
        <PanelHeader
          title="Recent"
          description={`${unread.length} unread of ${notifications.length} shown (newest 100).`}
        />
        <NotificationsInbox rows={notifications} />
      </Panel>
    </div>
  );
}
