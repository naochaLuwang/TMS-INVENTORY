import { Check, X } from "lucide-react";
import { capabilityRows, type RoleMatrix } from "@/modules/staff/capabilities";

function Tick({ granted, label }: { granted: boolean; label: string }) {
  return granted ? (
    <span className="text-success inline-flex items-center justify-center">
      <Check className="size-3.5" aria-hidden />
      <span className="sr-only">{label}: yes</span>
    </span>
  ) : (
    <span className="text-muted-foreground/40 inline-flex items-center justify-center">
      <X className="size-3.5" aria-hidden />
      <span className="sr-only">{label}: no</span>
    </span>
  );
}

export function RoleCapabilityMatrix({ matrix }: { matrix: RoleMatrix }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[12.5px]">
        <caption className="sr-only">
          What each role can do. A tick means the role holds the permission.
        </caption>
        <thead>
          <tr className="border-border border-b">
            <th
              scope="col"
              className="text-muted-foreground bg-surface-muted/60 px-3 py-2 text-left text-[11px] font-medium tracking-[0.08em] uppercase"
            >
              Capability
            </th>
            {matrix.roles.map((role) => (
              <th
                key={role.code}
                scope="col"
                className="text-muted-foreground bg-surface-muted/60 px-2 py-2 text-center text-[11px] font-medium whitespace-nowrap"
                title={role.name}
              >
                {role.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {capabilityRows.map((row, index) => {
            const newGroup =
              index === 0 || capabilityRows[index - 1]?.group !== row.group;
            return (
              <tr
                key={row.permission}
                className="border-border border-b last:border-0"
              >
                <th scope="row" className="px-3 py-1.5 text-left font-normal">
                  {newGroup ? (
                    <span className="text-muted-foreground block text-[10px] font-semibold tracking-[0.08em] uppercase">
                      {row.group}
                    </span>
                  ) : null}
                  {row.label}
                </th>
                {matrix.roles.map((role) => (
                  <td key={role.code} className="px-2 py-1.5 text-center">
                    <Tick
                      granted={(matrix.byRole[role.code] ?? []).includes(
                        row.permission,
                      )}
                      label={`${role.name} — ${row.label}`}
                    />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
