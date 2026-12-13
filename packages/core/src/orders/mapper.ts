import { MoneyDecimal, roundHalfUp, toDecimalString } from "../decimal.js";
import { DomainError } from "../errors.js";
import { DOCSTATUS } from "../lifecycle/transitions.js";
import type { WorkflowDefinition } from "../workflow/machine.js";

export type OrderDocType =
  | "Quotation"
  | "Sales Order"
  | "Delivery Note"
  | "Sales Invoice"
  | "RFQ"
  | "Purchase Order"
  | "Purchase Receipt"
  | "Purchase Invoice";

export interface SourceOrderLine {
  readonly id: string;
  readonly itemId: string | null;
  readonly itemCode: string;
  readonly qty: string;
  readonly processedQty: string;
  readonly rate: string;
}

export interface SourceOrderDoc {
  readonly id: string;
  readonly doctype: OrderDocType;
  readonly name: string;
  readonly companyId: string;
  readonly partyId: string;
  readonly partyName: string;
  readonly currency: string;
  readonly lines: readonly SourceOrderLine[];
}

export interface MappedTargetLine {
  readonly sourceLineId: string;
  readonly itemId: string | null;
  readonly itemCode: string;
  readonly qty: string;
  readonly rate: string;
}

export interface MappedTargetDoc {
  readonly sourceDoctype: OrderDocType;
  readonly sourceId: string;
  readonly sourceName: string;
  readonly targetDoctype: OrderDocType;
  readonly companyId: string;
  readonly partyId: string;
  readonly partyName: string;
  readonly currency: string;
  readonly lines: readonly MappedTargetLine[];
}

const ALLOWED_MAPPINGS: Readonly<Record<string, readonly OrderDocType[]>> = {
  Quotation: ["Sales Order"],
  "Sales Order": ["Delivery Note", "Sales Invoice"],
  "Delivery Note": ["Sales Invoice"],
  RFQ: ["Purchase Order"],
  "Purchase Order": ["Purchase Receipt", "Purchase Invoice"],
  "Purchase Receipt": ["Purchase Invoice"],
};

export function mapDocument(source: SourceOrderDoc, targetDoctype: OrderDocType): MappedTargetDoc {
  const allowedTargets = ALLOWED_MAPPINGS[source.doctype] ?? [];
  if (!allowedTargets.includes(targetDoctype)) {
    throw new DomainError(
      "VALIDATION",
      `Không hỗ trợ ánh xạ chứng từ từ "${source.doctype}" sang "${targetDoctype}".`,
    );
  }

  const lines: MappedTargetLine[] = [];
  for (const line of source.lines) {
    const remaining = new MoneyDecimal(line.qty).minus(line.processedQty);
    if (remaining.gt(0)) {
      lines.push({
        sourceLineId: line.id,
        itemId: line.itemId,
        itemCode: line.itemCode,
        qty: toDecimalString(remaining, 4),
        rate: line.rate,
      });
    }
  }

  if (lines.length === 0) {
    throw new DomainError(
      "VALIDATION",
      `Chứng từ nguồn ${source.name} đã xử lý đủ số lượng, không còn dòng để tạo ${targetDoctype}.`,
    );
  }

  return {
    sourceDoctype: source.doctype,
    sourceId: source.id,
    sourceName: source.name,
    targetDoctype,
    companyId: source.companyId,
    partyId: source.partyId,
    partyName: source.partyName,
    currency: source.currency,
    lines,
  };
}

export function assertWithinAllowance(params: {
  readonly sourceQty: string;
  readonly alreadyProcessedQty: string;
  readonly incomingQty: string;
  readonly allowancePercent?: string;
}): void {
  const src = new MoneyDecimal(params.sourceQty);
  const processed = new MoneyDecimal(params.alreadyProcessedQty);
  const incoming = new MoneyDecimal(params.incomingQty);
  const allowancePct = new MoneyDecimal(params.allowancePercent ?? "0");
  const maxAllowed = src.times(new MoneyDecimal(100).plus(allowancePct).div(100));

  if (processed.plus(incoming).gt(maxAllowed)) {
    throw new DomainError(
      "VALIDATION",
      `Số lượng xử lý (${toDecimalString(processed.plus(incoming), 4)}) vượt giới hạn cho phép (${toDecimalString(maxAllowed, 4)}, allowance ${toDecimalString(allowancePct, 2)}%).`,
    );
  }
}

export function computeProgressPercent(
  lines: ReadonlyArray<{ readonly qty: string; readonly processedQty: string }>,
): string {
  const totalQty = lines.reduce((s, l) => s.plus(l.qty), new MoneyDecimal(0));
  if (totalQty.lte(0)) return "0.00";
  const totalProcessed = lines.reduce(
    (s, l) => s.plus(MoneyDecimal.min(new MoneyDecimal(l.processedQty), new MoneyDecimal(l.qty))),
    new MoneyDecimal(0),
  );
  const pct = roundHalfUp(totalProcessed.times(100).div(totalQty), 2);
  return toDecimalString(MoneyDecimal.min(pct, new MoneyDecimal(100)), 2);
}

export function buildPurchaseOrderApprovalWorkflow(thresholdAmount: string): WorkflowDefinition {
  const threshold = new MoneyDecimal(thresholdAmount);
  return {
    id: "po-value-approval",
    doctype: "Purchase Order",
    initialState: "Nháp",
    states: [
      { name: "Nháp", docstatus: DOCSTATUS.DRAFT },
      { name: "Chờ duyệt", docstatus: DOCSTATUS.DRAFT },
      { name: "Đã duyệt", docstatus: DOCSTATUS.SUBMITTED, isTerminal: true },
      { name: "Từ chối", docstatus: DOCSTATUS.DRAFT },
    ],
    transitions: [
      {
        from: "Nháp",
        action: "Ghi sổ trực tiếp",
        to: "Đã duyệt",
        allowedRoles: ["Purchase User", "Purchase Manager", "System Manager"],
        guard: (ctx) => new MoneyDecimal(String(ctx.document.grand_total ?? "0")).lte(threshold),
      },
      {
        from: "Nháp",
        action: "Gửi duyệt",
        to: "Chờ duyệt",
        allowedRoles: ["Purchase User", "Purchase Manager", "System Manager"],
        guard: (ctx) => new MoneyDecimal(String(ctx.document.grand_total ?? "0")).gt(threshold),
      },
      {
        from: "Chờ duyệt",
        action: "Phê duyệt",
        to: "Đã duyệt",
        allowedRoles: ["Purchase Manager", "System Manager"],
        disallowSelfApproval: true,
      },
      {
        from: "Chờ duyệt",
        action: "Từ chối",
        to: "Từ chối",
        allowedRoles: ["Purchase Manager", "System Manager"],
        disallowSelfApproval: true,
      },
    ],
  };
}
