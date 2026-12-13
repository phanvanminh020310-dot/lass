import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MoneyDecimal } from "../decimal.js";
import { DomainError } from "../errors.js";
import { replayStockTimeline, type StockMovementInput } from "./valuation.js";

describe("Pure Stock Valuation Core: Moving Average, FIFO, Backdated Repost (M6-T02, M6-T04, §4.7)", () => {
  it("T-STK-1 (Moving Average): 10@100 -> 10@120 -> out 5 (550) -> 5@130 (rate 115)", () => {
    const res = replayStockTimeline(
      [
        {
          id: "m1",
          postingDatetime: "2026-06-01T08:00:00Z",
          creationSeq: 1,
          actualQty: "10",
          incomingRate: "100",
        },
        {
          id: "m2",
          postingDatetime: "2026-06-02T08:00:00Z",
          creationSeq: 2,
          actualQty: "10",
          incomingRate: "120",
        },
        { id: "m3", postingDatetime: "2026-06-03T08:00:00Z", creationSeq: 3, actualQty: "-5" },
        {
          id: "m4",
          postingDatetime: "2026-06-04T08:00:00Z",
          creationSeq: 4,
          actualQty: "5",
          incomingRate: "130",
        },
      ],
      "MOVING_AVERAGE",
    );

    expect(res.entries[0]?.valuationRate).toBe("100.0000");
    expect(res.entries[1]?.valuationRate).toBe("110.0000");
    expect(res.entries[1]?.stockValue).toBe("2200.0000");
    expect(res.entries[2]?.outgoingCost).toBe("550.0000");
    expect(res.entries[2]?.qtyAfterTransaction).toBe("15.0000");
    expect(res.entries[2]?.stockValue).toBe("1650.0000");
    expect(res.entries[3]?.qtyAfterTransaction).toBe("20.0000");
    expect(res.entries[3]?.stockValue).toBe("2300.0000");
    expect(res.entries[3]?.valuationRate).toBe("115.0000");
  });

  it("T-STK-2 (FIFO): layers [10@100, 10@120]; out 15 -> cost 1600, remaining 5@120 = 600", () => {
    const res = replayStockTimeline(
      [
        {
          id: "f1",
          postingDatetime: "2026-06-01T08:00:00Z",
          creationSeq: 1,
          actualQty: "10",
          incomingRate: "100",
        },
        {
          id: "f2",
          postingDatetime: "2026-06-02T08:00:00Z",
          creationSeq: 2,
          actualQty: "10",
          incomingRate: "120",
        },
        { id: "f3", postingDatetime: "2026-06-03T08:00:00Z", creationSeq: 3, actualQty: "-15" },
      ],
      "FIFO",
    );

    expect(res.entries[2]?.outgoingCost).toBe("1600.0000");
    expect(res.finalState.qty).toBe("5.0000");
    expect(res.finalState.stockValue).toBe("600.0000");
    expect(res.finalState.fifoLayers).toEqual([
      { receiptId: "f2", remainingQty: "5.0000", rate: "120.0000" },
    ]);
  });

  it("T-STK-3 (Backdated repost): day1 10@100, day3 out 5 (500) -> insert day2 10@120 => day3 cost 550 (+50 COGS diff), final qty 15 val 1650", () => {
    const before = replayStockTimeline(
      [
        {
          id: "d1",
          postingDatetime: "2026-06-01T08:00:00Z",
          creationSeq: 1,
          actualQty: "10",
          incomingRate: "100",
        },
        { id: "d3", postingDatetime: "2026-06-03T08:00:00Z", creationSeq: 2, actualQty: "-5" },
      ],
      "MOVING_AVERAGE",
    );
    expect(before.entries[1]?.outgoingCost).toBe("500.0000");

    // Insert backdated day2 10@120 with higher creationSeq
    const after = replayStockTimeline(
      [
        {
          id: "d1",
          postingDatetime: "2026-06-01T08:00:00Z",
          creationSeq: 1,
          actualQty: "10",
          incomingRate: "100",
        },
        { id: "d3", postingDatetime: "2026-06-03T08:00:00Z", creationSeq: 2, actualQty: "-5" },
        {
          id: "d2",
          postingDatetime: "2026-06-02T08:00:00Z",
          creationSeq: 3,
          actualQty: "10",
          incomingRate: "120",
        },
      ],
      "MOVING_AVERAGE",
    );

    const d2Entry = after.entries.find((e) => e.id === "d2");
    const d3Entry = after.entries.find((e) => e.id === "d3");
    expect(d2Entry?.qtyAfterTransaction).toBe("20.0000");
    expect(d2Entry?.valuationRate).toBe("110.0000");
    expect(d3Entry?.outgoingCost).toBe("550.0000");
    expect(
      new MoneyDecimal(d3Entry?.outgoingCost ?? "0")
        .minus(before.entries[1]?.outgoingCost ?? "0")
        .toFixed(2),
    ).toBe("50.00");
    expect(after.finalState.qty).toBe("15.0000");
    expect(after.finalState.stockValue).toBe("1650.0000");
  });

  it("blocks negative stock by default with INSUFFICIENT_STOCK", () => {
    expect(() =>
      replayStockTimeline(
        [{ id: "x", postingDatetime: "2026-06-01T00:00:00Z", creationSeq: 1, actualQty: "-1" }],
        "MOVING_AVERAGE",
      ),
    ).toThrow(DomainError);
  });

  it("Property (1000 runs): FIFO Σ layer value === stockValue AND repost(shuffled insert order) === chronological", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            isIn: fc.boolean(),
            qty: fc.integer({ min: 1, max: 20 }),
            rate: fc.integer({ min: 10, max: 500 }),
          }),
          { minLength: 1, maxLength: 12 },
        ),
        (ops) => {
          let runningQty = 0;
          const chrono: StockMovementInput[] = [];
          for (let i = 0; i < ops.length; i++) {
            const op = ops[i];
            if (!op) continue;
            const day = String(i + 1).padStart(2, "0");
            if (op.isIn || runningQty === 0) {
              runningQty += op.qty;
              chrono.push({
                id: `m-${i}`,
                postingDatetime: `2026-06-${day}T08:00:00Z`,
                creationSeq: i + 1,
                actualQty: String(op.qty),
                incomingRate: String(op.rate),
              });
            } else {
              const outQty = Math.min(op.qty, runningQty);
              runningQty -= outQty;
              chrono.push({
                id: `m-${i}`,
                postingDatetime: `2026-06-${day}T08:00:00Z`,
                creationSeq: i + 1,
                actualQty: String(-outQty),
              });
            }
          }

          const shuffled = [...chrono].reverse();
          const fifoChrono = replayStockTimeline(chrono, "FIFO");
          const fifoRepost = replayStockTimeline(shuffled, "FIFO");

          expect(fifoRepost.finalState.qty).toBe(fifoChrono.finalState.qty);
          expect(fifoRepost.finalState.stockValue).toBe(fifoChrono.finalState.stockValue);

          const layerSum = fifoChrono.finalState.fifoLayers.reduce(
            (sum, l) => sum.plus(new MoneyDecimal(l.remainingQty).times(l.rate)),
            new MoneyDecimal(0),
          );
          expect(layerSum.eq(fifoChrono.finalState.stockValue)).toBe(true);
        },
      ),
      { numRuns: 1000 },
    );
  });
});
