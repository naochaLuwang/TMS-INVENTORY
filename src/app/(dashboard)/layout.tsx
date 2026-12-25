import { LogOut } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getViewer } from "@/lib/auth/viewer";
import { signOut } from "@/lib/auth/actions";
import { DesktopSidebar } from "@/components/shared/desktop-sidebar";
import { TopBar } from "@/components/shared/top-bar";
import { MobileNav } from "@/components/shared/mobile-nav";
import { CapacitorBridge } from "@/components/shared/capacitor-bridge";
import { PullToRefresh } from "@/components/shared/pull-to-refresh";
import { RealtimeNotifications } from "@/components/shared/realtime-notifications";
import { displayUsername } from "@/lib/auth/username";

export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await requireUser();
  const viewer = await getViewer();
  const username = displayUsername(user.email, user.user_metadata?.username);

  return (
    <div className="min-h-screen lg:flex">
      <DesktopSidebar
        permissions={viewer.permissions}
        username={username}
        posKiosk={viewer.posKiosk}
        unreadNotifications={viewer.unreadNotifications}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <CapacitorBridge />
        <RealtimeNotifications userId={user.id} enabled={!viewer.posKiosk} />
        <TopBar
          accountLabel={username}
          permissions={viewer.permissions}
          managerElevation={viewer.managerElevation}
          unreadNotifications={viewer.unreadNotifications}
          posKiosk={viewer.posKiosk}
          accountSlot={
            <form action={signOut}>
              <button
                type="submit"
                className="border-border text-muted-foreground hover:text-foreground inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12.5px] transition-colors"
              >
                <LogOut className="size-3.5" aria-hidden />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </form>
          }
        />

        <PullToRefresh>
          <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-5 pb-24 sm:px-6 sm:pt-7 lg:pb-10">
            {children}
          </main>
        </PullToRefresh>
      </div>

      <MobileNav
        permissions={viewer.permissions}
        posKiosk={viewer.posKiosk}
        username={username}
      />
    </div>
  );
}
