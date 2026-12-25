import {
  listLiveActionAlerts,
  listMyNotifications,
} from "@/modules/notifications/server";
import { markAllNotificationsReadAction } from "@/modules/notifications/actions";
import { secondaryButtonClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { NotificationsInbox } from "./notifications-inbox";

export default async function NotificationsPage() {
  const [notifications, liveAlerts] = await Promise.all([
    listMyNotifications(),
    listLiveActionAlerts(),
  ]);
  const unread = notifications.filter((row) => row.readAt === null);
  const summary = [
    unread.length > 0 ? `${unread.length} unread` : null,
    liveAlerts.length > 0 ? `${liveAlerts.length} priority` : null,
  ].filter((part): part is string => part !== null);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        meta={
          summary.length > 0 ? (
            <span>{summary.join(" · ")}</span>
          ) : notifications.length > 0 ? (
            <span>All caught up</span>
          ) : undefined
        }
        actions={
          unread.length > 0 ? (
            <form action={markAllNotificationsReadAction}>
              <button
                type="submit"
                className={`${secondaryButtonClass} h-11 sm:h-9`}
              >
                Mark all read
              </button>
            </form>
          ) : null
        }
      />

      <Panel>
        <NotificationsInbox rows={notifications} liveAlerts={liveAlerts} />
      </Panel>
    </div>
  );
}
