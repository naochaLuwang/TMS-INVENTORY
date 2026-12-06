import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { signOut } from "@/lib/auth/actions";
import { SidebarNav } from "@/components/shared/sidebar-nav";

export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await requireUser();

  return (
    <div className="min-h-screen lg:flex">
      <aside className="border-border bg-surface hidden w-[232px] shrink-0 border-r lg:block">
        <div className="px-4 py-4">
          <Link href="/" className="text-sm font-semibold tracking-tight">
            TMS Inventory
          </Link>
        </div>
        <div className="px-2">
          <SidebarNav />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-border bg-surface sticky top-0 z-10 border-b">
          <div className="flex h-14 items-center justify-between gap-4 px-4 sm:px-6">
            <Link
              href="/"
              className="text-sm font-semibold tracking-tight lg:hidden"
            >
              TMS Inventory
            </Link>
            <div className="hidden min-w-0 flex-1 lg:block" />
            <div className="flex items-center gap-3">
              <span className="text-muted-foreground hidden max-w-[220px] truncate text-[13px] sm:inline">
                {user.email}
              </span>
              <form action={signOut}>
                <button
                  type="submit"
                  className="border-border hover:bg-surface-muted h-8 rounded-md border px-3 text-[13px]"
                >
                  Sign out
                </button>
              </form>
            </div>
          </div>
          <div className="border-border border-t px-2 py-1.5 lg:hidden">
            <SidebarNav />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
