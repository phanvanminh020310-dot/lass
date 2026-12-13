import { describe, expect, it } from "vitest";
import { DOCSTATUS } from "../lifecycle/transitions.js";
import {
  evaluateWorkflowTransition,
  getAvailableWorkflowActions,
  type WorkflowDefinition,
} from "./machine.js";

const PO_WORKFLOW: WorkflowDefinition = {
  id: "po-approval",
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
      action: "Gửi duyệt",
      to: "Chờ duyệt",
      allowedRoles: ["Purchase User", "Purchase Manager"],
      guard: (ctx) => Number(ctx.document.grand_total ?? 0) > 0,
    },
    {
      from: "Chờ duyệt",
      action: "Phê duyệt",
      to: "Đã duyệt",
      allowedRoles: ["Purchase Manager"],
      disallowSelfApproval: true,
    },
    {
      from: "Chờ duyệt",
      action: "Từ chối",
      to: "Từ chối",
      allowedRoles: ["Purchase Manager"],
      disallowSelfApproval: true,
    },
  ],
};

describe("Declarative Workflow State Machine (M1-T13)", () => {
  it("allows valid transitions with guard & role check and rejects invalid transitions", () => {
    // Guard blocks zero total
    const zeroTotal = evaluateWorkflowTransition(PO_WORKFLOW, {
      currentState: "Nháp",
      action: "Gửi duyệt",
      actorId: "u-creator",
      actorRoles: ["Purchase User"],
      documentOwnerId: "u-creator",
      document: { grand_total: "0" },
    });
    expect(zeroTotal.allowed).toBe(false);

    // Valid submit for approval
    const sent = evaluateWorkflowTransition(PO_WORKFLOW, {
      currentState: "Nháp",
      action: "Gửi duyệt",
      actorId: "u-creator",
      actorRoles: ["Purchase User"],
      documentOwnerId: "u-creator",
      document: { grand_total: "50000000" },
    });
    expect(sent.allowed).toBe(true);
    expect(sent.nextState).toBe("Chờ duyệt");

    // Invalid jump directly from Nháp to Phê duyệt
    const invalidJump = evaluateWorkflowTransition(PO_WORKFLOW, {
      currentState: "Nháp",
      action: "Phê duyệt",
      actorId: "u-mgr",
      actorRoles: ["Purchase Manager"],
      documentOwnerId: "u-creator",
      document: { grand_total: "50000000" },
    });
    expect(invalidJump.allowed).toBe(false);
  });

  it("blocks self-approval when disallowSelfApproval is enabled and allows distinct manager", () => {
    // Creator is ALSO Purchase Manager -> self-approval MUST be blocked
    const selfApprove = evaluateWorkflowTransition(PO_WORKFLOW, {
      currentState: "Chờ duyệt",
      action: "Phê duyệt",
      actorId: "u-mgr-1",
      actorRoles: ["Purchase Manager"],
      documentOwnerId: "u-mgr-1",
      document: { grand_total: "50000000" },
    });
    expect(selfApprove.allowed).toBe(false);
    expect(selfApprove.reason).toContain("tự phê duyệt");

    // Different manager approves -> succeeds with docstatus=1
    const otherMgr = evaluateWorkflowTransition(PO_WORKFLOW, {
      currentState: "Chờ duyệt",
      action: "Phê duyệt",
      actorId: "u-mgr-2",
      actorRoles: ["Purchase Manager"],
      documentOwnerId: "u-mgr-1",
      document: { grand_total: "50000000" },
    });
    expect(otherMgr.allowed).toBe(true);
    expect(otherMgr.nextState).toBe("Đã duyệt");
    expect(otherMgr.nextDocstatus).toBe(DOCSTATUS.SUBMITTED);

    expect(
      getAvailableWorkflowActions(PO_WORKFLOW, {
        currentState: "Chờ duyệt",
        actorId: "u-mgr-2",
        actorRoles: ["Purchase Manager"],
        documentOwnerId: "u-mgr-1",
        document: { grand_total: "50000000" },
      }),
    ).toEqual(["Phê duyệt", "Từ chối"]);
  });
});
