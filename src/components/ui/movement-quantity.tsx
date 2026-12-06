import { movementDirection } from "@/lib/movements";

export function MovementQuantity({
  movementType,
  signedQty,
}: {
  movementType: string;
  signedQty: number;
}) {
  const inbound = movementDirection(movementType, signedQty) === "in";

  return (
    <span className="inline-flex items-baseline justify-end gap-1.5 whitespace-nowrap">
      <span
        className={`font-medium tabular-nums ${
          inbound ? "text-success" : "text-danger"
        }`}
      >
        {inbound ? "+" : "−"}
        {Math.abs(signedQty)}
      </span>
      <span className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
        {inbound ? "in" : "out"}
      </span>
    </span>
  );
}
