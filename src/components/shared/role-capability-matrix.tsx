import { ChevronDown } from "lucide-react";
import { capabilityRows, type RoleMatrix } from "@/modules/staff/capabilities";

export function RoleCapabilityMatrix({ matrix }: { matrix: RoleMatrix }) {
  return (
    <div className="space-y-3">
      <p className="text-muted-foreground px-1 text-[11.5px]">
        Open a role to see what it can do. Roles are fixed; this is a reference.
      </p>
      <div className="space-y-2">
        {matrix.roles.map((role) => {
          const granted = new Set(matrix.byRole[role.code] ?? []);
          const rows = capabilityRows.filter((row) =>
            granted.has(row.permission),
          );
          const groups = rows.reduce<Record<string, string[]>>((acc, row) => {
            (acc[row.group] ??= []).push(row.label);
            return acc;
          }, {});

          return (
            <details
              key={role.code}
              className="group border-border bg-surface rounded-lg border"
            >
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-2.5 [&::-webkit-details-marker]:hidden">
                <span className="text-[13px] font-medium">{role.name}</span>
                <span className="text-muted-foreground text-[11.5px]">
                  {rows.length} capabilit{rows.length === 1 ? "y" : "ies"}
                </span>
                <ChevronDown
                  className="text-muted-foreground ml-auto size-4 transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <div className="border-border space-y-3 border-t px-3.5 py-3">
                {Object.entries(groups).map(([group, labels]) => (
                  <div key={group}>
                    <p className="text-muted-foreground text-[10px] font-semibold tracking-[0.08em] uppercase">
                      {group}
                    </p>
                    <ul className="mt-1.5 flex flex-wrap gap-1.5">
                      {labels.map((label) => (
                        <li
                          key={label}
                          className="bg-surface-muted rounded-full px-2 py-0.5 text-[11.5px]"
                        >
                          {label}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                {rows.length === 0 ? (
                  <p className="text-muted-foreground text-[12px]">
                    No capabilities.
                  </p>
                ) : null}
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}
