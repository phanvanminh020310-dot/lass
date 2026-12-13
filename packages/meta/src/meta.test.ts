import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  buildFormLayout,
  buildListColumns,
  buildStandardFilters,
  buildZodSchema,
  SAMPLE_DOCTYPES,
} from "./index.js";

describe("DocType metadata & generators (M1-T01, §4.1)", () => {
  it("matches snapshot for list columns, form layout, and standard filters across 3 sample DocTypes", () => {
    const output = SAMPLE_DOCTYPES.map((dt) => ({
      name: dt.name,
      module: dt.module,
      isSubmittable: dt.isSubmittable,
      namingRule: dt.namingRule,
      listColumns: buildListColumns(dt),
      formLayout: buildFormLayout(dt),
      standardFilters: buildStandardFilters(dt),
    }));

    expect(output).toMatchSnapshot();
  });

  it("validates generated payloads with fast-check and enforces decimal strings (P3)", () => {
    const assetDocType = SAMPLE_DOCTYPES[2];
    expect(assetDocType).toBeDefined();
    if (!assetDocType) return;

    const schema = buildZodSchema(assetDocType);

    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 60 }).filter((s) => s.trim().length > 0),
        fc.uuid(),
        fc.uuid(),
        fc.integer({ min: 0, max: 1_000_000_000 }),
        fc.integer({ min: 1, max: 600 }),
        fc.integer({ min: 2020, max: 2035 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 28 }),
        (assetName, company, site, cents, months, year, month, day) => {
          const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const payload = {
            asset_name: assetName,
            company,
            site,
            gross_purchase_amount: `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`,
            useful_life_months: months,
            available_for_use_date: date,
          };
          const parsed = schema.safeParse(payload);
          expect(parsed.success).toBe(true);
        },
      ),
      { numRuns: 1000 },
    );

    // Rejects JS number for Currency field (P3)
    const badFloat = schema.safeParse({
      asset_name: "Laptop",
      company: "LVN",
      site: "SITE-HN",
      gross_purchase_amount: 12000000.5,
      useful_life_months: 36,
      available_for_use_date: "2026-01-01",
    });
    expect(badFloat.success).toBe(false);
  });
});
