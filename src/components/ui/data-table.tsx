import type { ReactNode } from "react";
import { EmptyState } from "./empty-state";

export type Column<T> = {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  align?: "left" | "right";
  primary?: boolean;
  hideOnMobile?: boolean;
};

export function DataTable<T>({
  columns,
  rows,
  getKey,
  emptyTitle,
  emptyDescription,
  emptyAction,
  caption,
}: {
  columns: Column<T>[];
  rows: T[];
  getKey: (row: T) => string;
  emptyTitle: string;
  emptyDescription?: ReactNode;
  emptyAction?: ReactNode;
  caption?: string;
}) {
  if (rows.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  const primary = columns.find((column) => column.primary) ?? columns[0];
  const secondary = columns.filter(
    (column) => column !== primary && !column.hideOnMobile,
  );

  return (
    <>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full border-collapse text-[13px]">
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead>
            <tr className="border-border border-b">
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={`text-muted-foreground bg-surface-muted/60 px-4 py-2 text-[11px] font-medium tracking-[0.08em] uppercase ${
                    column.align === "right" ? "text-right" : "text-left"
                  }`}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={getKey(row)}
                className="border-border hover:bg-surface-muted/60 border-b transition-colors last:border-0"
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={`px-4 py-2.5 align-middle ${
                      column.align === "right"
                        ? "text-right tabular-nums"
                        : "text-left"
                    }`}
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-border divide-y sm:hidden">
        {rows.map((row) => (
          <li key={getKey(row)} className="px-4 py-3">
            <div className="text-[13px] font-medium">{primary.cell(row)}</div>
            {secondary.length > 0 ? (
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
                {secondary.map((column) => (
                  <div key={column.key} className="min-w-0">
                    <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
                      {column.header}
                    </dt>
                    <dd
                      className={`mt-0.5 text-[12.5px] break-words ${
                        column.align === "right" ? "tabular-nums" : ""
                      }`}
                    >
                      {column.cell(row)}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </li>
        ))}
      </ul>
    </>
  );
}
