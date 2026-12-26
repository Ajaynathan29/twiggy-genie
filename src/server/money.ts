// Convert decimal digits directly. Never multiply a fractional JS number by 100.
export function rupeesToPaise(rupees: number) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(rupees));
  if (!match) throw new RangeError("Expected non-negative rupees with at most two decimals");
  const value = Number(match[1] + (match[2] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(value)) throw new RangeError("Amount exceeds safe integer range");
  return value;
}
