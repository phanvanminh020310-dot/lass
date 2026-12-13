import { MoneyDecimal, roundHalfUp, toDecimalString } from "../decimal.js";
import { DomainError } from "../errors.js";

export type ValuationMethod = "MOVING_AVERAGE" | "FIFO";

export interface FifoLayer {
  readonly receiptId: string;
  readonly remainingQty: string;
  readonly rate: string;
}

export interface StockValuationState {
  readonly qty: string;
  readonly stockValue: string;
  readonly valuationRate: string;
  readonly fifoLayers: readonly FifoLayer[];
}

export interface StockMovementInput {
  readonly id: string;
  readonly postingDatetime: string;
  readonly creationSeq: number;
  readonly actualQty: string;
  readonly incomingRate?: string;
}

export interface ComputedStockEntry {
  readonly id: string;
  readonly actualQty: string;
  readonly incomingRate: string;
  readonly valuationRate: string;
  readonly qtyAfterTransaction: string;
  readonly stockValue: string;
  readonly stockValueDifference: string;
  readonly outgoingCost: string;
}

export interface StockTimelineResult {
  readonly entries: readonly ComputedStockEntry[];
  readonly finalState: StockValuationState;
}

export const EMPTY_STOCK_STATE: StockValuationState = {
  qty: "0.0000",
  stockValue: "0.0000",
  valuationRate: "0.0000",
  fifoLayers: [],
};

export function applyStockMovement(
  state: StockValuationState,
  movement: StockMovementInput,
  method: ValuationMethod,
  options: { readonly allowNegativeStock?: boolean; readonly precision?: number } = {},
): { readonly entry: ComputedStockEntry; readonly nextState: StockValuationState } {
  const p = options.precision ?? 4;
  const allowNegative = options.allowNegativeStock === true;

  const oldQty = new MoneyDecimal(state.qty);
  const oldValue = new MoneyDecimal(state.stockValue);
  const oldRate = new MoneyDecimal(state.valuationRate);
  const deltaQty = new MoneyDecimal(movement.actualQty);
  const newQty = oldQty.plus(deltaQty);

  if (newQty.isNegative() && !allowNegative) {
    throw new DomainError(
      "INSUFFICIENT_STOCK",
      `Không đủ tồn kho: hiện có ${toDecimalString(oldQty, p)}, yêu cầu xuất ${toDecimalString(deltaQty.abs(), p)}.`,
    );
  }

  let newValue: InstanceType<typeof MoneyDecimal>;
  let newRate: InstanceType<typeof MoneyDecimal>;
  let outgoingCost = new MoneyDecimal(0);
  let nextLayers: FifoLayer[] = state.fifoLayers.map((l) => ({ ...l }));
  const incomingRateDec = new MoneyDecimal(movement.incomingRate ?? "0");

  if (deltaQty.gt(0)) {
    // Receipt
    const addedValue = roundHalfUp(deltaQty.times(incomingRateDec), p);
    newValue = oldValue.plus(addedValue);
    newRate = newQty.gt(0) ? roundHalfUp(newValue.div(newQty), p) : incomingRateDec;
    if (method === "FIFO") {
      nextLayers.push({
        receiptId: movement.id,
        remainingQty: toDecimalString(deltaQty, p),
        rate: toDecimalString(incomingRateDec, p),
      });
    }
  } else if (deltaQty.lt(0)) {
    // Issue
    const issueQty = deltaQty.abs();
    if (method === "FIFO") {
      let toConsume = issueQty;
      const updatedLayers: FifoLayer[] = [];

      for (const layer of nextLayers) {
        const layerQty = new MoneyDecimal(layer.remainingQty);
        if (toConsume.lte(0)) {
          updatedLayers.push(layer);
          continue;
        }
        const take = MoneyDecimal.min(toConsume, layerQty);
        outgoingCost = outgoingCost.plus(roundHalfUp(take.times(layer.rate), p));
        const rem = layerQty.minus(take);
        toConsume = toConsume.minus(take);
        if (rem.gt(0)) {
          updatedLayers.push({ ...layer, remainingQty: toDecimalString(rem, p) });
        }
      }
      if (toConsume.gt(0)) {
        outgoingCost = outgoingCost.plus(roundHalfUp(toConsume.times(oldRate), p));
      }
      nextLayers = updatedLayers;
      newValue = newQty.eq(0) ? new MoneyDecimal(0) : oldValue.minus(outgoingCost);
      newRate = newQty.gt(0) ? roundHalfUp(newValue.div(newQty), p) : oldRate;
    } else {
      // MOVING_AVERAGE
      outgoingCost = roundHalfUp(issueQty.times(oldRate), p);
      newValue = newQty.eq(0) ? new MoneyDecimal(0) : oldValue.minus(outgoingCost);
      newRate = newQty.gt(0) ? roundHalfUp(newValue.div(newQty), p) : oldRate;
    }
  } else {
    newValue = oldValue;
    newRate = oldRate;
  }

  const valueDiff = newValue.minus(oldValue);

  const entry: ComputedStockEntry = {
    id: movement.id,
    actualQty: toDecimalString(deltaQty, p),
    incomingRate: toDecimalString(incomingRateDec, p),
    valuationRate: toDecimalString(newRate, p),
    qtyAfterTransaction: toDecimalString(newQty, p),
    stockValue: toDecimalString(newValue, p),
    stockValueDifference: toDecimalString(valueDiff, p),
    outgoingCost: toDecimalString(outgoingCost, p),
  };

  const nextState: StockValuationState = {
    qty: toDecimalString(newQty, p),
    stockValue: toDecimalString(newValue, p),
    valuationRate: toDecimalString(newRate, p),
    fifoLayers: nextLayers,
  };

  return { entry, nextState };
}

export function replayStockTimeline(
  movements: readonly StockMovementInput[],
  method: ValuationMethod,
  options: {
    readonly initialState?: StockValuationState;
    readonly allowNegativeStock?: boolean;
    readonly precision?: number;
  } = {},
): StockTimelineResult {
  const sorted = [...movements].sort((a, b) => {
    const dt = a.postingDatetime.localeCompare(b.postingDatetime);
    if (dt !== 0) return dt;
    return a.creationSeq - b.creationSeq;
  });

  let state = options.initialState ?? EMPTY_STOCK_STATE;
  const entries: ComputedStockEntry[] = [];

  for (const m of sorted) {
    const res = applyStockMovement(state, m, method, options);
    entries.push(res.entry);
    state = res.nextState;
  }

  return { entries, finalState: state };
}
