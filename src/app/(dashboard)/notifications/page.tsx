import Link from "next/link";
import { listMyNotifications } from "@/modules/notifications/server";
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/modules/notifications/actions";
import { formatDateTime } from "@/lib/format";
import { buttonClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";

export default async function NotificationsPage() {
  const notifications = await listMyNotifications();
  const unread = notifications.filter((row) => row.readAt === null);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        subtitle="Approval requests and decisions on documents you raised or can approve."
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
        {notifications.length === 0 ? (
          <EmptyState
            title="Nothing yet"
            description="Approval requests and document decisions will appear here."
          />
        ) : (
          <ul className="divide-border divide-y">
            {notifications.map((row) => {
              const isUnread = row.readAt === null;
              return (
                <li
                  key={row.id}
                  className={`flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-5 ${
                    isUnread ? "bg-surface-muted/40" : ""
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-[13px] font-medium">
                      {isUnread ? (
                        <span
                          aria-label="Unread"
                          className="bg-accent inline-block size-1.5 shrink-0 rounded-full"
                        />
                      ) : null}
                      {row.href ? (
                        <Link href={row.href} className="hover:underline">
                          {row.title}
                        </Link>
                      ) : (
                        row.title
                      )}
                    </p>
                    {row.body ? (
                      <p className="text-muted-foreground mt-0.5 truncate text-[12.5px]">
                        {row.body}
                      </p>
                    ) : null}
                    <p className="text-muted-foreground mt-0.5 text-[11.5px]">
                      {formatDateTime(row.createdAt)}
                    </p>
                  </div>
                  {isUnread ? (
                    <form action={markNotificationReadAction}>
                      <input type="hidden" name="id" value={row.id} />
                      <button
                        type="submit"
                        className="text-muted-foreground hover:text-foreground text-[12px] underline-offset-2 hover:underline"
                      >
                        Mark read
                      </button>
                    </form>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
