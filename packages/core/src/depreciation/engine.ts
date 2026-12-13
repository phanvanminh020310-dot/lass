import { MoneyDecimal, roundHalfUp, toDecimalString } from "../decimal.js";
import { DomainError } from "../errors.js";

export type DepreciationMethod = "STRAIGHT_LINE" | "DECLINING_BALANCE";

export interface DepreciationScheduleInput {
  readonly cost: string;
  readonly salvage: string;
  readonly usefulLifePeriods: number;
  readonly startDate: string;
  readonly method: DepreciationMethod;
  readonly rate?: string; // decimal fraction e.g. "0.20" for 20%
  readonly periodUnit?: "MONTH" | "YEAR";
  readonly precision?: number;
}

export interface DepreciationScheduleRow {
  readonly periodIdx: number;
  readonly scheduleDate: string;
  readonly depreciationAmount: string;
  readonly accumulatedDepreciation: string;
  readonly netBookValue: string;
}

function addPeriodsIso(startIso: string, periodsToAdd: number, unit: "MONTH" | "YEAR"): string {
  const [yStr, mStr, dStr] = startIso.split("-");
  const y = Number.parseInt(yStr ?? "2026", 10);
  const m = Number.parseInt(mStr ?? "1", 10) - 1;
  const d = Number.parseInt(dStr ?? "1", 10);
  const targetMonthIndex = unit === "YEAR" ? m + periodsToAdd * 12 : m + periodsToAdd;
  const targetYear = y + Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, lastDay);
  const dt = new Date(Date.UTC(targetYear, targetMonth, clampedDay));
  return dt.toISOString().slice(0, 10);
}

export function generateDepreciationSchedule(
  input: DepreciationScheduleInput,
): readonly DepreciationScheduleRow[] {
  const p = input.precision ?? 2;
  const unit = input.periodUnit ?? "MONTH";
  const cost = new MoneyDecimal(input.cost);
  const salvage = new MoneyDecimal(input.salvage);

  if (cost.lte(0)) {
    throw new DomainError("VALIDATION", "Nguyên giá tài sản phải lớn hơn 0.");
  }
  if (salvage.isNegative() || salvage.gt(cost)) {
    throw new DomainError("VALIDATION", "Giá trị thu hồi phải nằm trong khoảng [0, nguyên giá].");
  }
  if (!Number.isInteger(input.usefulLifePeriods) || input.usefulLifePeriods <= 0) {
    throw new DomainError("VALIDATION", "Số kỳ khấu hao phải là số nguyên dương.");
  }

  const depreciableTotal = cost.minus(salvage);
  if (depreciableTotal.eq(0)) return [];

  const rows: DepreciationScheduleRow[] = [];
  let accumulated = new MoneyDecimal(0);
  let nbv = cost;

  if (input.method === "STRAIGHT_LINE") {
    const basePerPeriod = roundHalfUp(depreciableTotal.div(input.usefulLifePeriods), p);
    for (let k = 1; k <= input.usefulLifePeriods; k++) {
      const amount =
        k === input.usefulLifePeriods
          ? roundHalfUp(depreciableTotal.minus(accumulated), p)
          : MoneyDecimal.min(basePerPeriod, depreciableTotal.minus(accumulated));

      accumulated = accumulated.plus(amount);
      nbv = cost.minus(accumulated);

      rows.push({
        periodIdx: k,
        scheduleDate: addPeriodsIso(input.startDate, k, unit),
        depreciationAmount: toDecimalString(amount, p),
        accumulatedDepreciation: toDecimalString(accumulated, p),
        netBookValue: toDecimalString(nbv, p),
      });
    }
    return rows;
  }

  // DECLINING_BALANCE
  const rate = new MoneyDecimal(input.rate ?? "0.20");
  if (rate.lte(0) || rate.gt(1)) {
    throw new DomainError("VALIDATION", "Tỷ lệ khấu hao số dư giảm dần phải nằm trong (0, 1].");
  }

  for (let k = 1; k <= input.usefulLifePeriods; k++) {
    const maxRemaining = nbv.minus(salvage);
    if (maxRemaining.lte(0)) break;

    const computed = roundHalfUp(nbv.times(rate), p);
    const amount =
      k === input.usefulLifePeriods
        ? roundHalfUp(maxRemaining, p)
        : MoneyDecimal.min(computed, maxRemaining);

    accumulated = accumulated.plus(amount);
    nbv = cost.minus(accumulated);

    rows.push({
      periodIdx: k,
      scheduleDate: addPeriodsIso(input.startDate, k, unit),
      depreciationAmount: toDecimalString(amount, p),
      accumulatedDepreciation: toDecimalString(accumulated, p),
      netBookValue: toDecimalString(nbv, p),
    });
  }

  return rows;
}
