import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { BrandLockup } from "@/components/shared/brand";
import { CapacitorHomeRedirect } from "@/components/shared/capacitor-home-redirect";

export const metadata: Metadata = {
  title: "The Makeup Store Operations",
  description:
    "Inventory, POS and online order operations for THE MAKEUP STORE.",
};

const operations = [
  { number: "01", label: "Stocked", href: "/stock" },
  { number: "02", label: "Sold", href: "/pos" },
  { number: "03", label: "Synced", href: "/online-orders" },
];

const routes = [
  ["POS", "Sell, shift and receipt", "/pos"],
  ["Online orders", "Website orders and invoices", "/online-orders"],
  ["Stock", "Balances, batches and ledger", "/stock"],
  ["Reports", "Valuation and movement history", "/reports"],
] as const;

function WarehouseVisual() {
  return (
    <div
      aria-label="Operations control surface showing branches, POS stations and online order flow"
      role="img"
      className="border-foreground/10 bg-surface-muted relative h-[230px] overflow-hidden rounded-[4px] border sm:h-[300px] lg:h-[360px]"
    >
      <div className="absolute inset-0 [background-image:linear-gradient(to_right,#19191912_1px,transparent_1px),linear-gradient(to_bottom,#19191912_1px,transparent_1px)] [background-size:34px_34px] opacity-40" />
      <div className="text-foreground/45 absolute top-5 left-5 font-mono text-[9px] tracking-[0.16em] uppercase">
        operations control / live structure
      </div>
      <div className="bg-primary/25 absolute top-[28%] left-[11%] h-px w-[58%]" />
      <div className="bg-primary/25 absolute top-[28%] left-[11%] h-[43%] w-px" />
      <div className="bg-primary/25 absolute top-[71%] left-[11%] h-px w-[58%]" />
      <div className="bg-primary/25 absolute top-[28%] left-[69%] h-[43%] w-px" />
      <div className="bg-accent absolute top-[28%] left-[11%] size-2 -translate-x-1/2 -translate-y-1/2 rounded-full" />
      <div className="bg-primary absolute top-[71%] left-[69%] size-2 -translate-x-1/2 -translate-y-1/2 rounded-full" />
      <div className="border-foreground/15 bg-background/80 absolute top-[18%] right-[8%] w-[24%] border p-3 shadow-[0_8px_24px_-18px_rgb(0_0_0/0.25)]">
        <p className="text-foreground/45 font-mono text-[9px] tracking-[0.12em] uppercase">
          location / POS-A
        </p>
        <p className="mt-4 text-[12px] font-medium">Sellable stock</p>
        <div className="bg-primary/10 mt-2 h-1">
          <div className="bg-accent h-full w-[68%]" />
        </div>
        <p className="text-foreground/55 mt-2 font-mono text-[10px]">
          batch / FEFO / ready
        </p>
      </div>
      <div className="bg-primary text-primary-foreground absolute bottom-[10%] left-[19%] px-3 py-2 shadow-[0_10px_24px_-18px_rgb(0_0_0/0.25)]">
        <p className="text-primary-foreground/55 font-mono text-[9px] tracking-[0.12em] uppercase">
          order route
        </p>
        <p className="mt-1 text-[11px] font-medium">website → branch</p>
      </div>
      <div className="text-foreground/45 absolute right-[7%] bottom-[11%] font-mono text-[9px] uppercase">
        one ledger for stock and sales
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <main className="bg-background text-foreground min-h-screen overflow-x-hidden">
      <CapacitorHomeRedirect />
      <nav className="fixed top-0 right-0 left-0 z-50 px-6 py-4 sm:px-10 sm:py-5 md:px-14">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandLockup />
          </Link>
          <div className="hidden items-center gap-8 md:flex">
            {[
              ["Product", "#product"],
              ["Operations", "#operations"],
              ["Controls", "#controls"],
              ["Company", "#company"],
            ].map(([label, href]) => (
              <a
                key={href}
                href={href}
                className="text-foreground/65 hover:text-foreground text-sm transition-colors duration-200"
              >
                {label}
              </a>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/sign-in"
              className="bg-primary text-primary-foreground hover:bg-primary/90 rounded-lg px-5 py-2.5 text-sm font-medium transition-colors duration-200"
            >
              Open dashboard
            </Link>
          </div>
        </div>
      </nav>

      <section
        id="product"
        className="relative flex min-h-screen flex-col overflow-hidden pt-24 sm:pt-28 md:pt-32"
      >
        <div className="pointer-events-none absolute inset-0 -z-0 bg-[radial-gradient(circle_at_70%_26%,var(--accent-soft)_0,transparent_27%)]" />
        <div className="relative z-10 mx-auto grid w-full max-w-7xl flex-1 gap-8 px-6 sm:px-10 md:px-14 lg:grid-cols-12 lg:items-center lg:gap-12">
          <div className="lg:col-span-6">
            <p className="text-foreground/45 font-mono text-[10px] tracking-[0.2em] uppercase">
              THE MAKEUP STORE / RETAIL OPERATIONS
            </p>
            <h1 className="mt-4 max-w-[12ch] text-5xl leading-[1.05] font-normal tracking-[-0.06em] sm:text-6xl md:text-7xl lg:text-[86px]">
              Operations that keep moving.
            </h1>
            <p className="text-foreground/65 mt-5 max-w-md text-sm leading-relaxed md:mt-7 md:text-base">
              One operating system for stock, POS counters, website orders and
              every branch decision across THE MAKEUP STORE.
            </p>
            <Link
              href="/sign-in"
              className="bg-primary text-primary-foreground hover:bg-primary/90 mt-7 inline-flex items-center gap-2 rounded-lg px-6 py-3 text-sm font-medium transition-colors duration-200 sm:mt-9"
            >
              Enter the workspace
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
          <div className="lg:col-span-6">
            <WarehouseVisual />
          </div>
        </div>

        <div className="relative z-10 mx-auto mt-8 w-full max-w-5xl px-4 sm:px-6 md:mt-10">
          <div className="border-border bg-background/90 border border-b-0 px-5 pt-7 shadow-sm backdrop-blur-sm sm:px-8 sm:pt-10 md:px-12 md:pt-12">
            <div className="grid gap-7 md:grid-cols-2 md:gap-16">
              <div>
                <p className="text-foreground/50 text-[11px] font-medium tracking-[0.2em] uppercase">
                  WHAT DO WE DO?
                </p>
                <h2 className="mt-3 text-3xl leading-tight font-normal tracking-tight sm:text-4xl">
                  One system from
                  <br className="hidden sm:block" /> shelf to sale.
                </h2>
              </div>
              <p className="text-foreground/65 self-end text-sm leading-relaxed md:text-[15px]">
                Retail operations built for a business where stock, a busy
                counter and website orders all need the same audit trail.
              </p>
            </div>
            <div className="bg-border mt-7 h-px w-full sm:mt-9" />
            <div
              id="operations"
              className="grid gap-2 py-2 sm:grid-cols-3 sm:gap-3"
            >
              {operations.map((operation) => (
                <Link
                  key={operation.number}
                  href={operation.href}
                  className="group bg-surface-muted hover:bg-surface-sunken flex items-center justify-between px-4 py-3.5 transition-all duration-200 sm:px-6 sm:py-4"
                >
                  <span>
                    <span className="text-foreground/40">
                      {operation.number}
                    </span>
                    <span className="text-foreground/30 mx-2">/</span>
                    <span className="font-medium">{operation.label}</span>
                  </span>
                  <ArrowRight
                    className="text-muted-foreground group-hover:text-foreground size-4 transition-all duration-200 group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section
        id="controls"
        className="border-foreground/10 bg-surface-muted border-t px-6 py-20 sm:px-10 md:px-14"
      >
        <div className="mx-auto grid max-w-7xl gap-10 md:grid-cols-[1fr_1.4fr] md:items-start">
          <h2 className="max-w-sm text-3xl font-normal tracking-tight sm:text-4xl">
            The details are the system.
          </h2>
          <div className="border-foreground/15 grid gap-0 border-t">
            {[
              [
                "Batch aware",
                "FEFO allocation and expiry eligibility are checked at the transaction boundary.",
              ],
              [
                "Branch and station aware",
                "Branches, warehouses and POS stations see only the stock, sales and documents they are allowed to operate.",
              ],
              [
                "End-to-end accountable",
                "Stock movements, sales, returns and website order updates stay traceable. Corrections compensate; they never erase history.",
              ],
            ].map(([title, detail]) => (
              <div
                key={title}
                className="border-foreground/15 grid gap-2 border-b py-5 sm:grid-cols-[180px_1fr] sm:gap-8"
              >
                <p className="text-sm font-medium">{title}</p>
                <p className="text-foreground/65 max-w-lg text-sm leading-relaxed">
                  {detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer
        id="company"
        className="text-foreground/55 flex flex-wrap items-center justify-between gap-4 px-6 py-7 text-xs sm:px-10 md:px-14"
      >
        <span>The Makeup Store Operations · Internal use</span>
        <div className="flex items-center gap-5">
          {routes.slice(0, 2).map(([label, , href]) => (
            <Link
              key={label}
              href={href}
              className="hover:text-foreground transition-colors"
            >
              {label}
            </Link>
          ))}
          <Link href="/sign-in" className="text-foreground font-medium">
            Sign in
          </Link>
        </div>
      </footer>
    </main>
  );
}
