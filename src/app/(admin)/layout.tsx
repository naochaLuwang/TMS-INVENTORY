import Link from "next/link";
import {
  ArrowLeft,
  BadgeCheck,
  Gift,
  History,
  LogOut,
  MapPin,
  ScanLine,
  Sparkles,
  TicketPercent,
  Users,
} from "lucide-react";
import { requireAdmin } from "@/lib/auth/session";
import { signOut } from "@/lib/auth/actions";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { BrandLockup } from "@/components/shared/brand";
import { displayUsername } from "@/lib/auth/username";

export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await requireAdmin();
  const username = displayUsername(user.email, user.user_metadata?.username);

  return (
    <div className="min-h-screen lg:flex">
      <aside className="border-border bg-surface sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col border-r lg:flex">
        <div className="border-border flex h-14 items-center border-b px-4">
          <BrandLockup descriptor="Admin console" />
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
            href="/admin/stations"
            className="text-muted-foreground hover:bg-surface-muted hover:text-foreground flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px]"
          >
            <ScanLine className="size-4" aria-hidden />
            POS stations
          </Link>
          <Link
            href="/admin/associates"
            className="text-muted-foreground hover:bg-surface-muted hover:text-foreground flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px]"
          >
            <BadgeCheck className="size-4" aria-hidden />
            Sales associates
          </Link>
          <Link
            href="/admin/coupons"
            className="text-muted-foreground hover:bg-surface-muted hover:text-foreground flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px]"
          >
            <TicketPercent className="size-4" aria-hidden />
            POS coupons
          </Link>
          <Link
            href="/admin/promos"
            className="text-muted-foreground hover:bg-surface-muted hover:text-foreground flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px]"
          >
            <Sparkles className="size-4" aria-hidden />
            Auto-promos
          </Link>
          <Link
            href="/admin/gift-cards"
            className="text-muted-foreground hover:bg-surface-muted hover:text-foreground flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px]"
          >
            <Gift className="size-4" aria-hidden />
            Gift cards
          </Link>
          <Link
            href="/locations"
            className="text-muted-foreground hover:bg-surface-muted hover:text-foreground flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px]"
          >
            <MapPin className="size-4" aria-hidden />
            Locations
          </Link>
          <Link
            href="/admin/audit"
            className="text-muted-foreground hover:bg-surface-muted hover:text-foreground flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px]"
          >
            <History className="size-4" aria-hidden />
            Audit logs
          </Link>
        </nav>

        <div className="border-border space-y-2 border-t p-3">
          <Link
            href="/dashboard"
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
            @{username}
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-border bg-surface sticky top-0 z-20 border-b lg:hidden">
          <div className="flex h-14 items-center gap-3 px-4">
            <Link href="/admin/users" className="min-w-0">
              <BrandLockup descriptor="Admin console" />
            </Link>
            <Link
              href="/admin/stations"
              className="text-muted-foreground text-[12.5px]"
            >
              Stations
            </Link>
            <Link
              href="/admin/associates"
              className="text-muted-foreground text-[12.5px]"
            >
              Associates
            </Link>
            <Link
              href="/locations"
              className="text-muted-foreground text-[12.5px]"
            >
              Locations
            </Link>
            <Link
              href="/dashboard"
              className="text-muted-foreground text-[12.5px]"
            >
              Operations
            </Link>
            <ThemeToggle />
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
