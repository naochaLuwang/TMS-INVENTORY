import { LogOut } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getViewer } from "@/lib/auth/viewer";
import { signOut } from "@/lib/auth/actions";
import { SidebarNav } from "@/components/shared/sidebar-nav";
import { TopBar } from "@/components/shared/top-bar";
import { MobileNav } from "@/components/shared/mobile-nav";

export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await requireUser();
  const viewer = await getViewer();

  return (
    <div className="min-h-screen lg:flex">
      <aside className="border-border bg-surface sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r lg:flex">
        <div className="border-border flex h-14 items-center gap-2.5 border-b px-4">
          <span className="bg-primary text-primary-foreground grid size-7 shrink-0 place-items-center rounded-md text-[10px] font-semibold tracking-wide">
            TMS
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold tracking-tight">
              TMS Inventory
            </p>
            <p className="text-muted-foreground truncate text-[11px]">
              THE MAKEUP STORE
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto py-4">
          <SidebarNav permissions={viewer.permissions} />
        </div>

        <div className="border-border border-t px-4 py-3">
          <p className="text-muted-foreground truncate text-[11px]">
            Signed in as {user.email}
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          email={user.email ?? ""}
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

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-5 pb-24 sm:px-6 sm:pt-7 lg:pb-10">
          {children}
        </main>
      </div>

      <MobileNav permissions={viewer.permissions} />
    </div>
  );
}
