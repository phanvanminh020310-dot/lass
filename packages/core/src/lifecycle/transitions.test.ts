import { describe, expect, it } from "vitest";
import {
  DOCSTATUS,
  DOCSTATUS_ACTIONS,
  DOCSTATUS_TRANSITIONS,
  canTransition,
  type DocStatus,
  type DocStatusAction,
} from "./transitions.js";

describe("DocStatus transition table & canTransition (M1-T02, §4.2)", () => {
  const expectedSubmittable: Record<DocStatus, Record<DocStatusAction, boolean>> = {
    [DOCSTATUS.DRAFT]: {
      save: true,
      submit: true,
      cancel: false,
      amend: false,
      delete: true,
      update_after_submit: false,
    },
    [DOCSTATUS.SUBMITTED]: {
      save: false,
      submit: false,
      cancel: true,
      amend: false,
      delete: false,
      update_after_submit: true,
    },
    [DOCSTATUS.CANCELLED]: {
      save: false,
      submit: false,
      cancel: false,
      amend: true,
      delete: false,
      update_after_submit: false,
    },
  };

  it("verifies every cell of (docstatus × action) for submittable DocTypes", () => {
    const statuses: readonly DocStatus[] = [
      DOCSTATUS.DRAFT,
      DOCSTATUS.SUBMITTED,
      DOCSTATUS.CANCELLED,
    ];

    for (const status of statuses) {
      for (const action of DOCSTATUS_ACTIONS) {
        const result = canTransition(status, action, true);
        expect(result.allowed, `status=${status} action=${action}`).toBe(
          expectedSubmittable[status][action],
        );
        if (result.allowed) {
          expect(result.nextDocstatus).toBe(DOCSTATUS_TRANSITIONS[status][action].nextDocstatus);
        } else {
          expect(result.reason).toBeDefined();
        }
      }
    }
  });

  it("blocks submit/cancel/amend/update_after_submit for non-submittable DocTypes", () => {
    expect(canTransition(DOCSTATUS.DRAFT, "save", false).allowed).toBe(true);
    expect(canTransition(DOCSTATUS.DRAFT, "delete", false).allowed).toBe(true);
    expect(canTransition(DOCSTATUS.DRAFT, "submit", false).allowed).toBe(false);
    expect(canTransition(DOCSTATUS.SUBMITTED, "cancel", false).allowed).toBe(false);
    expect(canTransition(DOCSTATUS.CANCELLED, "amend", false).allowed).toBe(false);
    expect(canTransition(DOCSTATUS.SUBMITTED, "update_after_submit", false).allowed).toBe(false);
  });
});
