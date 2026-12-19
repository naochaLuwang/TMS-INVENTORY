import Link from "next/link";
import { ArrowLeft, LogOut, MapPin, Users } from "lucide-react";
import { requireAdmin } from "@/lib/auth/session";
import { signOut } from "@/lib/auth/actions";

export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await requireAdmin();

  return (
    <div className="min-h-screen lg:flex">
      <aside className="border-border bg-surface sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r lg:flex">
        <div className="border-border flex h-14 items-center gap-2.5 border-b px-4">
          <span className="bg-foreground text-background grid size-7 shrink-0 place-items-center rounded-md text-[10px] font-semibold tracking-wide">
            ADM
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold tracking-tight">
              TMS Admin
            </p>
            <p className="text-muted-foreground truncate text-[11px]">
              THE MAKEUP STORE
            </p>
          </div>
        </div>

        <nav
          aria-label="Admin"
          className="flex-1 space-y-1 overflow-y-auto p-3"
        >
          <Link
            href="/admin/users"
            className="text-muted-foreground hover:bg-surface-muted hover:text-foreground flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px]"
          >
            <Users className="size-4" aria-hidden />
            Staff
          </Link>
          <Link
            href="/locations"
            className="text-muted-foreground hover:bg-surface-muted hover:text-foreground flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px]"
          >
            <MapPin className="size-4" aria-hidden />
            Locations
          </Link>
        </nav>

        <div className="border-border space-y-2 border-t p-3">
          <Link
            href="/"
            className="text-muted-foreground hover:bg-surface-muted hover:text-foreground flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px]"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Back to inventory
          </Link>
          <form action={signOut}>
            <button
              type="submit"
              className="text-muted-foreground hover:bg-surface-muted hover:text-foreground flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px]"
            >
              <LogOut className="size-4" aria-hidden />
              Sign out
            </button>
          </form>
          <p className="text-muted-foreground truncate px-2.5 pt-1 text-[11px]">
            {user.email}
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-border bg-surface sticky top-0 z-20 border-b lg:hidden">
          <div className="flex h-14 items-center gap-3 px-4">
            <Link href="/admin/users" className="text-[13px] font-semibold">
              TMS Admin
            </Link>
            <Link
              href="/locations"
              className="text-muted-foreground text-[12.5px]"
            >
              Locations
            </Link>
            <Link href="/" className="text-muted-foreground text-[12.5px]">
              Inventory
            </Link>
            <form action={signOut}>
              <button
                type="submit"
                className="border-border text-muted-foreground inline-flex h-8 items-center rounded-md border px-2.5 text-[12.5px]"
              >
                Sign out
              </button>
            </form>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1100px] flex-1 px-4 pt-5 pb-10 sm:px-6 sm:pt-7">
          {children}
        </main>
      </div>
    </div>
  );
}
