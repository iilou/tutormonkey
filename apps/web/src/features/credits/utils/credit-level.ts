export type CreditLevel = "good" | "low" | "out";

export const DAILY_REFILL_USD = 0.2;
const GOOD_ABOVE_USD = 1;
const LOW_ABOVE_USD = 0.2;

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function creditLevel(balance: number): CreditLevel {
  if (balance > GOOD_ABOVE_USD) {
    return "good";
  }
  if (balance > LOW_ABOVE_USD) {
    return "low";
  }
  return "out";
}

export function formatCredit(balance: number) {
  return dollars.format(balance);
}
