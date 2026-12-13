import { Decimal } from "decimal.js";

export const MoneyDecimal = Decimal.clone({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export type DecimalInput = Decimal.Value;

export function toDecimal(value: DecimalInput): Decimal {
  return new MoneyDecimal(value);
}

export function roundHalfUp(value: DecimalInput, scale: number): Decimal {
  return new MoneyDecimal(value).toDecimalPlaces(scale, Decimal.ROUND_HALF_UP);
}

export function toDecimalString(value: DecimalInput, scale: number): string {
  return roundHalfUp(value, scale).toFixed(scale);
}
