import Link from "next/link";
import { SupplierForm } from "../supplier-form";
import { backLinkClass } from "@/components/shared/form";

export default function NewSupplierPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/procurement/suppliers" className={backLinkClass}>
          ← Suppliers
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          New supplier
        </h1>
      </div>
      <section className="bg-surface rounded-md border p-5">
        <SupplierForm />
      </section>
    </div>
  );
}
