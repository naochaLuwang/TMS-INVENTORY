"use client";

import { useActionState } from "react";
import {
  setCatalogStatusAction,
  type FormState,
} from "@/modules/catalog/actions";
import {
  dangerButtonClass,
  FormError,
  secondaryButtonClass,
} from "@/components/shared/form";

const initialState: FormState = {};

export function CatalogStatusForm({
  entity,
  id,
  variantId,
  status,
}: {
  entity: "product" | "variant";
  id: string;
  variantId: string;
  status: string;
}) {
  const [state, action, pending] = useActionState(
    setCatalogStatusAction,
    initialState,
  );
  const archiving = status !== "archived";
  const noun = entity === "product" ? "product" : "SKU";

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="entity" value={entity} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="variantId" value={variantId} />
      <input
        type="hidden"
        name="status"
        value={archiving ? "archived" : "active"}
      />
      <button
        type="submit"
        disabled={pending}
        className={archiving ? dangerButtonClass : secondaryButtonClass}
      >
        {pending
          ? "Saving..."
          : archiving
            ? `Archive ${noun}`
            : `Restore ${noun}`}
      </button>
      <FormError error={state.error} correlationId={state.correlationId} />
    </form>
  );
}
