import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export default async function OverviewPage() {
  const user = await requireUser();
  const supabase = await createClient();

  const [profileResult, locationCount, productCount, variantCount, balances] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("full_name, email")
        .eq("id", user.id)
        .maybeSingle(),
      supabase.from("locations").select("*", { count: "exact", head: true }),
      supabase.from("products").select("*", { count: "exact", head: true }),
      supabase
        .from("product_variants")
        .select("*", { count: "exact", head: true }),
      supabase.from("inventory_balances").select("on_hand_qty, reserved_qty"),
    ]);

  const unitsOnHand =
    balances.data?.reduce((sum, row) => sum + row.on_hand_qty, 0) ?? 0;
  const unitsReserved =
    balances.data?.reduce((sum, row) => sum + row.reserved_qty, 0) ?? 0;
  const profile = profileResult.data;

  const cards = [
    { label: "Locations", value: locationCount.count ?? 0 },
    { label: "Products", value: productCount.count ?? 0 },
    { label: "Variants", value: variantCount.count ?? 0 },
    { label: "Units on hand", value: unitsOnHand },
    { label: "Units reserved", value: unitsReserved },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Overview</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Signed in as{" "}
          {profile?.full_name ?? profile?.email ?? user.email ?? "staff"}.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {cards.map((card) => (
          <div key={card.label} className="bg-surface rounded-md border p-4">
            <p className="text-muted-foreground text-[11px] font-medium tracking-wide uppercase">
              {card.label}
            </p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {(locationCount.count ?? 0) === 0 ? (
        <section className="bg-surface rounded-md border p-5">
          <h2 className="text-sm font-semibold">No location assigned yet</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Ask an administrator to assign a role and location before posting
            stock.
          </p>
        </section>
      ) : null}
    </div>
  );
}
