import { describe, expect, it } from "vitest";
import { evaluatePricingRules, type PricingRuleDef } from "./rules.js";

const RULES: readonly PricingRuleDef[] = [
  {
    id: "r-vip-10",
    name: "Giảm giá VIP 10%",
    priority: 10,
    customerGroup: "VIP",
    discountPercent: "10",
    validFrom: "2026-01-01",
    validTo: "2026-12-31",
  },
  {
    id: "r-bulk-15",
    name: "Chiết khấu sỉ >= 50 cái",
    priority: 20,
    minQty: "50",
    discountPercent: "15",
    validFrom: "2026-01-01",
    validTo: "2026-12-31",
  },
  {
    id: "r-fixed-rate",
    name: "Giá đặc biệt sản phẩm A",
    priority: 30,
    itemCode: "ITEM-A",
    overrideRate: "80.00",
    validFrom: "2026-01-01",
    validTo: "2026-12-31",
  },
];

describe("Deterministic Pricing Rule engine with explain (M4-T08)", () => {
  it("selects highest priority matching rule deterministically and explains applied + skipped reasons", () => {
    const res = evaluatePricingRules(RULES, {
      itemCode: "ITEM-A",
      customerGroup: "VIP",
      qty: "60",
      baseRate: "100.00",
      postingDate: "2026-06-01",
      precision: 2,
    });

    expect(res.appliedRuleId).toBe("r-fixed-rate");
    expect(res.finalRate).toBe("80.00");
    expect(res.explanations.some((e) => e.ruleId === "r-fixed-rate" && e.applied)).toBe(true);
    expect(
      res.explanations.some(
        (e) => e.ruleId === "r-bulk-15" && !e.applied && e.reason.includes("ưu tiên"),
      ),
    ).toBe(true);
  });

  it("applies percentage discount when higher priority rule does not match item", () => {
    const res = evaluatePricingRules(RULES, {
      itemCode: "ITEM-B",
      customerGroup: "VIP",
      qty: "60",
      baseRate: "200.00",
      postingDate: "2026-06-01",
      precision: 2,
    });

    expect(res.appliedRuleId).toBe("r-bulk-15");
    expect(res.finalRate).toBe("170.00");
  });
});
