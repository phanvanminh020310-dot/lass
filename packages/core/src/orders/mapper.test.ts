import { describe, expect, it } from "vitest";
import { DomainError } from "../errors.js";
import { evaluateWorkflowTransition } from "../workflow/machine.js";
import {
  assertWithinAllowance,
  buildPurchaseOrderApprovalWorkflow,
  computeProgressPercent,
  mapDocument,
} from "./mapper.js";

describe("Document mapper, allowance guard, progress % & PO value approval workflow (M7-T01, M7-T06)", () => {
  it("maps only remaining unprocessed qty and updates progress percentage accurately", () => {
    const mapped = mapDocument(
      {
        id: "so-1",
        doctype: "Sales Order",
        name: "SO-2026-00001",
        companyId: "c1",
        partyId: "p1",
        partyName: "Acme",
        currency: "VND",
        lines: [
          { id: "l1", itemId: "i1", itemCode: "SKU-1", qty: "10", processedQty: "4", rate: "100" },
          { id: "l2", itemId: "i2", itemCode: "SKU-2", qty: "5", processedQty: "5", rate: "200" },
        ],
      },
      "Delivery Note",
    );

    expect(mapped.lines).toHaveLength(1);
    expect(mapped.lines[0]?.sourceLineId).toBe("l1");
    expect(mapped.lines[0]?.qty).toBe("6.0000");

    expect(
      computeProgressPercent([
        { qty: "10", processedQty: "4" },
        { qty: "5", processedQty: "5" },
      ]),
    ).toBe("60.00");
  });

  it("enforces over-processing allowance% strictly", () => {
    // 10 + 10% allowance = max 11
    expect(() =>
      assertWithinAllowance({
        sourceQty: "10",
        alreadyProcessedQty: "6",
        incomingQty: "5",
        allowancePercent: "10",
      }),
    ).not.toThrow();

    expect(() =>
      assertWithinAllowance({
        sourceQty: "10",
        alreadyProcessedQty: "6",
        incomingQty: "5.1",
        allowancePercent: "10",
      }),
    ).toThrow(DomainError);
  });

  it("M7-T06: requires approval for PO above threshold and blocks self-approval", () => {
    const wf = buildPurchaseOrderApprovalWorkflow("50000000");

    // PO > 50M cannot bypass approval directly
    expect(
      evaluateWorkflowTransition(wf, {
        currentState: "Nháp",
        action: "Ghi sổ trực tiếp",
        actorId: "u-buyer",
        actorRoles: ["Purchase Manager"],
        documentOwnerId: "u-buyer",
        document: { grand_total: "80000000" },
      }).allowed,
    ).toBe(false);

    // Self-approval blocked
    expect(
      evaluateWorkflowTransition(wf, {
        currentState: "Chờ duyệt",
        action: "Phê duyệt",
        actorId: "u-mgr-1",
        actorRoles: ["Purchase Manager"],
        documentOwnerId: "u-mgr-1",
        document: { grand_total: "80000000" },
      }).allowed,
    ).toBe(false);

    // Distinct manager succeeds
    expect(
      evaluateWorkflowTransition(wf, {
        currentState: "Chờ duyệt",
        action: "Phê duyệt",
        actorId: "u-mgr-2",
        actorRoles: ["Purchase Manager"],
        documentOwnerId: "u-mgr-1",
        document: { grand_total: "80000000" },
      }).allowed,
    ).toBe(true);
  });
});
