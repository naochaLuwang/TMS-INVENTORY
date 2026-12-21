import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { can, getViewer } from "@/lib/auth/viewer";
import { createClient } from "@/lib/supabase/server";

export type GlobalSearchResult = {
  href: string;
  label: string;
  group: string;
  hint?: string;
};

function cleanQuery(raw: string): string {
  return raw
    .replace(/[,()"'\\*%]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 64);
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const viewer = await getViewer();
  const url = new URL(request.url);
  const q = cleanQuery(url.searchParams.get("q") ?? "");
  if (q.length < 2) {
    return NextResponse.json({ results: [] });
  }

  const supabase = await createClient();
  const pattern = `*${q}*`;

  const [catalogRes, salesRes, invoicesRes] = await Promise.all([
    can(viewer, "catalog.read")
      ? supabase
          .from("product_variants")
          .select("id, sku, name, products(name)")
          .or(`sku.ilike.${pattern},name.ilike.${pattern}`)
          .order("sku")
          .limit(5)
      : Promise.resolve({ data: null }),
    can(viewer, "pos.read")
      ? supabase
          .from("sales")
          .select("id, sale_no, customer_name, customer_phone")
          .or(
            `sale_no.ilike.${pattern},customer_name.ilike.${pattern},customer_phone.ilike.${pattern}`,
          )
          .order("created_at", { ascending: false })
          .limit(4)
      : Promise.resolve({ data: null }),
    can(viewer, "procurement.read")
      ? supabase
          .from("goods_receipts")
          .select("id, grn_no, supplier_invoice_no")
          .eq("source", "direct_invoice")
          .or(`grn_no.ilike.${pattern},supplier_invoice_no.ilike.${pattern}`)
          .order("created_at", { ascending: false })
          .limit(4)
      : Promise.resolve({ data: null }),
  ]);

  const results: GlobalSearchResult[] = [];

  for (const row of (catalogRes.data ?? []) as {
    id: string;
    sku: string;
    name: string;
    products: { name: string } | { name: string }[] | null;
  }[]) {
    const product = Array.isArray(row.products)
      ? row.products[0]
      : row.products;
    results.push({
      href: `/catalogue/${row.id}`,
      label: product?.name ?? row.name,
      hint: row.sku,
      group: "Product",
    });
  }

  for (const row of (salesRes.data ?? []) as {
    id: string;
    sale_no: string;
    customer_name: string | null;
    customer_phone: string | null;
  }[]) {
    results.push({
      href: `/pos/sales/${row.id}`,
      label: row.sale_no,
      hint:
        [row.customer_name, row.customer_phone].filter(Boolean).join(" · ") ||
        undefined,
      group: "POS sale",
    });
  }

  for (const row of (invoicesRes.data ?? []) as {
    id: string;
    grn_no: string;
    supplier_invoice_no: string | null;
  }[]) {
    results.push({
      href: `/procurement/purchase-invoices/${row.id}`,
      label: row.grn_no,
      hint: row.supplier_invoice_no
        ? `Ref ${row.supplier_invoice_no}`
        : undefined,
      group: "Purchase invoice",
    });
  }

  return NextResponse.json({ results });
}
