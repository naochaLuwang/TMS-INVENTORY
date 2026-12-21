const L = [
  "0001101",
  "0011001",
  "0010011",
  "0111101",
  "0100011",
  "0110001",
  "0101111",
  "0111011",
  "0110111",
  "0001011",
];

const G = [
  "0100111",
  "0110011",
  "0011011",
  "0100001",
  "0011101",
  "0111001",
  "0000101",
  "0010001",
  "0001001",
  "0010111",
];

const R = [
  "1110010",
  "1100110",
  "1101100",
  "1000010",
  "1011100",
  "1001110",
  "1010000",
  "1000100",
  "1001000",
  "1110100",
];

const PARITY = [
  "LLLLLL",
  "LLGLGG",
  "LLGGLG",
  "LLGGGL",
  "LGLLGG",
  "LGGLLG",
  "LGGGLL",
  "LGLGLG",
  "LGLGGL",
  "LGGLGL",
];

/** EAN-13 modules for a 13-digit code, or UPC-A padded with a leading zero. */
function ean13Bits(value: string) {
  const raw = value.replace(/\D/g, "");
  const digits = raw.length === 12 ? `0${raw}` : raw;
  if (digits.length !== 13) return null;

  const first = Number(digits[0]);
  let left = "";
  for (let index = 1; index <= 6; index += 1) {
    const digit = Number(digits[index]);
    left += PARITY[first]?.[index - 1] === "G" ? G[digit] : L[digit];
  }
  let right = "";
  for (let index = 7; index <= 12; index += 1) {
    right += R[Number(digits[index])];
  }

  return `00000000000${"101"}${left}${"01010"}${right}${"101"}0000000`;
}

export function BarcodeGraphic({
  value,
  className = "",
}: {
  value: string;
  className?: string;
}) {
  const bits = ean13Bits(value);
  if (!bits) {
    return (
      <span className={`font-mono text-[11px] ${className}`}>{value}</span>
    );
  }

  return (
    <div className={className}>
      <svg
        viewBox={`0 0 ${bits.length} 32`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Barcode ${value}`}
        className="h-8 w-full"
        shapeRendering="crispEdges"
      >
        {[...bits].map((bit, index) =>
          bit === "1" ? (
            <rect
              key={index}
              x={index}
              y={0}
              width={1}
              height={32}
              fill="currentColor"
            />
          ) : null,
        )}
      </svg>
      <p className="mt-0.5 truncate text-center font-mono text-[10px] tracking-[0.16em]">
        {value}
      </p>
    </div>
  );
}
