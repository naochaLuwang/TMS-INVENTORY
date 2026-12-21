import {
  primaryButtonClass,
  secondaryButtonClass,
  selectClass,
} from "@/components/shared/form";
import type { PosLocation } from "@/modules/pos/server";

export function LocationPicker({
  action,
  locations,
  selectedId,
  inline = false,
}: {
  action: string;
  locations: PosLocation[];
  selectedId: string;
  inline?: boolean;
}) {
  if (locations.length <= 1) return null;

  if (inline) {
    return (
      <form action={action} method="get" className="flex items-center gap-2">
        <label htmlFor="pos-location" className="sr-only">
          Location
        </label>
        <div className="w-44 sm:w-52">
          <select
            id="pos-location"
            name="loc"
            defaultValue={selectedId}
            className={selectClass}
          >
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.code} · {location.name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={secondaryButtonClass}>
          Switch
        </button>
      </form>
    );
  }

  return (
    <form
      action={action}
      method="get"
      className="border-border bg-surface shadow-card flex flex-wrap items-end gap-2 rounded-lg border p-3"
    >
      <div className="w-full space-y-1.5 sm:w-64">
        <label
          htmlFor="pos-location"
          className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
        >
          Location
        </label>
        <select
          id="pos-location"
          name="loc"
          defaultValue={selectedId}
          className={selectClass}
        >
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.code} · {location.name}
            </option>
          ))}
        </select>
      </div>
      <button type="submit" className={primaryButtonClass}>
        Switch
      </button>
    </form>
  );
}
