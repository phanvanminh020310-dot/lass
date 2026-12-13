import { MoneyDecimal, roundHalfUp, toDecimalString } from "../decimal.js";

export interface PricingRuleDef {
  readonly id: string;
  readonly name: string;
  readonly priority: number;
  readonly itemCode?: string;
  readonly customerGroup?: string;
  readonly minQty?: string;
  readonly discountPercent?: string;
  readonly overrideRate?: string;
  readonly validFrom?: string;
  readonly validTo?: string;
}

export interface PricingContext {
  readonly itemCode: string;
  readonly customerGroup?: string;
  readonly qty: string;
  readonly baseRate: string;
  readonly postingDate: string;
  readonly precision?: number;
}

export interface PricingRuleExplanation {
  readonly ruleId: string;
  readonly ruleName: string;
  readonly applied: boolean;
  readonly reason: string;
}

export interface PricingEvaluationResult {
  readonly appliedRuleId: string | null;
  readonly finalRate: string;
  readonly discountPercent: string;
  readonly explanations: readonly PricingRuleExplanation[];
}

export function evaluatePricingRules(
  rules: readonly PricingRuleDef[],
  ctx: PricingContext,
): PricingEvaluationResult {
  const precision = ctx.precision ?? 2;
  const qtyDec = new MoneyDecimal(ctx.qty);
  const baseRate = new MoneyDecimal(ctx.baseRate);

  const sorted = [...rules].sort((a, b) =>
    b.priority !== a.priority ? b.priority - a.priority : a.id.localeCompare(b.id),
  );

  const explanations: PricingRuleExplanation[] = [];
  let winner: PricingRuleDef | null = null;

  for (const rule of sorted) {
    if (rule.validFrom && ctx.postingDate < rule.validFrom) {
      explanations.push({
        ruleId: rule.id,
        ruleName: rule.name,
        applied: false,
        reason: `Chưa tới ngày hiệu lực (${rule.validFrom}).`,
      });
      continue;
    }
    if (rule.validTo && ctx.postingDate > rule.validTo) {
      explanations.push({
        ruleId: rule.id,
        ruleName: rule.name,
        applied: false,
        reason: `Đã hết hạn áp dụng (${rule.validTo}).`,
      });
      continue;
    }
    if (rule.itemCode && rule.itemCode !== ctx.itemCode) {
      explanations.push({
        ruleId: rule.id,
        ruleName: rule.name,
        applied: false,
        reason: `Không khớp mã hàng (${rule.itemCode}).`,
      });
      continue;
    }
    if (rule.customerGroup && rule.customerGroup !== ctx.customerGroup) {
      explanations.push({
        ruleId: rule.id,
        ruleName: rule.name,
        applied: false,
        reason: `Không khớp nhóm khách hàng (${rule.customerGroup}).`,
      });
      continue;
    }
    if (rule.minQty && qtyDec.lt(rule.minQty)) {
      explanations.push({
        ruleId: rule.id,
        ruleName: rule.name,
        applied: false,
        reason: `Số lượng (${ctx.qty}) nhỏ hơn mức tối thiểu (${rule.minQty}).`,
      });
      continue;
    }

    if (winner !== null) {
      explanations.push({
        ruleId: rule.id,
        ruleName: rule.name,
        applied: false,
        reason: `Bị bỏ qua do quy tắc "${winner.name}" có độ ưu tiên cao hơn (${winner.priority} >= ${rule.priority}).`,
      });
      continue;
    }

    winner = rule;
    explanations.push({
      ruleId: rule.id,
      ruleName: rule.name,
      applied: true,
      reason: `Áp dụng theo độ ưu tiên cao nhất (${rule.priority}).`,
    });
  }

  if (!winner) {
    return {
      appliedRuleId: null,
      finalRate: toDecimalString(baseRate, precision),
      discountPercent: "0.00",
      explanations,
    };
  }

  if (winner.overrideRate !== undefined) {
    return {
      appliedRuleId: winner.id,
      finalRate: toDecimalString(new MoneyDecimal(winner.overrideRate), precision),
      discountPercent: "0.00",
      explanations,
    };
  }

  const discPct = new MoneyDecimal(winner.discountPercent ?? "0");
  const finalRate = roundHalfUp(
    baseRate.times(new MoneyDecimal(100).minus(discPct)).div(100),
    precision,
  );
  return {
    appliedRuleId: winner.id,
    finalRate: toDecimalString(finalRate, precision),
    discountPercent: toDecimalString(discPct, 2),
    explanations,
  };
}
