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

const maxCents = 100_000_000n;

/** Says what is wrong with an amount, or returns null when it can be sent. */
export function amountProblem(amount: string): string | null {
  if (!/^\d+(\.\d{1,2})?$/.test(amount)) return "Write an amount like 100 or 12.50.";
  const cents = toCents(amount);
  if (cents <= 0n || cents > maxCents) return "Write an amount from 0.01 to 1,000,000 TL.";
  return null;
}
