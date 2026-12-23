"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Printer } from "lucide-react";
import type { StorageBinRow } from "@/modules/inventory/server";
import {
  upsertStorageBinAction,
  type FormState,
} from "@/modules/inventory/actions";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  selectClass,
} from "@/components/shared/form";
import { Panel, PanelHeader } from "@/components/ui/panel";

const initialState: FormState = {};

export function BinsWorkspace({
  bins,
  locations,
  canEdit,
}: {
  bins: StorageBinRow[];
  locations: { id: string; code: string; name: string }[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(
    upsertStorageBinAction,
    initialState,
  );
  const [qrByBin, setQrByBin] = useState<Record<string, string>>({});

  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state.ok, router]);

  useEffect(() => {
    let active = true;
    Promise.all(
      bins.map(async (b) => {
        const url = await QRCode.toDataURL(b.code, { width: 96, margin: 1 });
        return [b.id, url] as const;
      }),
    )
      .then((entries) => {
        if (active) setQrByBin(Object.fromEntries(entries));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [bins]);

  return (
    <div className="space-y-5">
      {canEdit ? (
        <Panel className="no-print">
          <PanelHeader
            title="Add or update shelf / bin tag"
            description="Create scannable shelf codes like R1-LIPS or A2-SERUMS."
          />
          <form
            action={action}
            className="border-border grid gap-3 border-t px-4 py-4 sm:grid-cols-3 sm:px-5"
          >
            <Field label="Location" htmlFor="bin-loc">
              <select
                id="bin-loc"
                name="locationId"
                required
                defaultValue={locations[0]?.id}
                className={selectClass}
              >
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.code} · {l.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Bin / shelf code" htmlFor="bin-code">
              <input
                id="bin-code"
                name="code"
                required
                maxLength={40}
                placeholder="e.g. R1-LIPS"
                className={`${inputClass} font-mono uppercase`}
              />
            </Field>
            <Field label="Label / description (optional)" htmlFor="bin-name">
              <input
                id="bin-name"
                name="name"
                maxLength={80}
                placeholder="e.g. Lipsticks Rack 1"
                className={inputClass}
              />
            </Field>
            <div className="sm:col-span-3">
              <FormError
                error={state.error}
                correlationId={state.correlationId}
              />
              {state.ok ? (
                <p className="text-success mb-2 text-[12px]">Bin saved.</p>
              ) : null}
              <button
                type="submit"
                disabled={pending}
                className={primaryButtonClass}
              >
                {pending ? "Saving…" : "Save bin"}
              </button>
            </div>
          </form>
        </Panel>
      ) : null}

      <Panel>
        <PanelHeader
          title={`Shelf & bin tags (${bins.length})`}
          description="Print and stick these QR tags on racks and shelves."
          actions={
            bins.length > 0 ? (
              <button
                type="button"
                onClick={() => window.print()}
                className={`${secondaryButtonClass} no-print`}
              >
                <Printer className="mr-1.5 inline size-3.5" aria-hidden />
                Print tags
              </button>
            ) : null
          }
        />
        {bins.length === 0 ? (
          <p className="text-muted-foreground border-border border-t px-4 py-6 text-[12.5px] sm:px-5">
            No shelf bins created yet.
          </p>
        ) : (
          <div className="border-border grid gap-3 border-t p-4 sm:grid-cols-2 md:grid-cols-3 print:grid-cols-3">
            {bins.map((b) => (
              <div
                key={b.id}
                className="border-border flex break-inside-avoid items-center justify-between gap-3 rounded-lg border p-3 print:border-black/40"
              >
                <div className="min-w-0">
                  <p className="text-muted-foreground text-[10.5px] font-medium uppercase">
                    {b.locationCode} · {b.locationName}
                  </p>
                  <p className="mt-0.5 font-mono text-[15px] font-bold">
                    {b.code}
                  </p>
                  {b.name ? (
                    <p className="text-muted-foreground truncate text-[11.5px]">
                      {b.name}
                    </p>
                  ) : null}
                </div>
                {qrByBin[b.id] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={qrByBin[b.id]}
                    alt={`QR for ${b.code}`}
                    className="size-16 shrink-0"
                  />
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
