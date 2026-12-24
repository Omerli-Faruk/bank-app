// Amounts stay strings or BigInt cents. A JavaScript number would lose precision.

export function toCents(amount: string): bigint {
  const negative = amount.startsWith("-");
  const [whole, fraction = ""] = amount.replace("-", "").split(".");
  const cents = BigInt(whole + fraction.padEnd(2, "0"));
  return negative ? -cents : cents;
}

export function fromCents(cents: bigint): string {
  const digits = (cents < 0n ? -cents : cents).toString().padStart(3, "0");
  return `${cents < 0n ? "-" : ""}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

export function formatMoney(amount: string, showPlus = false): string {
  const negative = amount.startsWith("-");
  const [whole, fraction] = amount.replace("-", "").split(".");
  const sign = negative ? "\u2212" : showPlus ? "+" : "";
  return `${sign}${whole.replace(/\B(?=(\d{3})+$)/g, ",")}.${fraction} TL`;
}

/** Accepts a decimal comma, because people type one. */
export function cleanAmount(input: string): string {
  return input.trim().replace(",", ".");
}

export function isAmount(amount: string): boolean {
  return /^\d{1,7}(\.\d{1,2})?$/.test(amount) && toCents(amount) > 0n;
}
