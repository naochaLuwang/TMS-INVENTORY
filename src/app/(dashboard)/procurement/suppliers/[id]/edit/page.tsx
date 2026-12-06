import Link from "next/link";
import { notFound } from "next/navigation";
import { getSupplier } from "@/modules/procurement/server";
import { SupplierForm } from "../../supplier-form";
import { backLinkClass } from "@/components/shared/form";

export default async function EditSupplierPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supplier = await getSupplier(id);
  if (!supplier) notFound();

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/procurement/suppliers" className={backLinkClass}>
          ← Suppliers
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Edit supplier
        </h1>
      </div>
      <section className="bg-surface rounded-md border p-5">
        <SupplierForm supplier={supplier} />
      </section>
    </div>
  );
}
