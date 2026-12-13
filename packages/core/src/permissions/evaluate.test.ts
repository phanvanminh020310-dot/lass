import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { DOCSTATUS, type DocStatus } from "../lifecycle/transitions.js";
import {
  computeCollectionPermissions,
  computeDocumentPermissions,
  evaluate,
  evaluateFieldAccess,
  PERMISSION_ACTIONS,
  type PermissionAction,
  type PermissionDocContext,
  type PermissionDocTypeMeta,
  type PermissionUserContext,
} from "./evaluate.js";

const SAMPLE_DOCTYPE: PermissionDocTypeMeta = {
  name: "Asset",
  isSubmittable: true,
  linkFields: [
    { fieldname: "companyId", targetDoctype: "Company" },
    { fieldname: "siteId", targetDoctype: "Site" },
  ],
  permissions: [
    {
      role: "Asset Manager",
      permlevel: 0,
      read: true,
      write: true,
      create: true,
      delete: true,
      submit: true,
      cancel: true,
      amend: true,
    },
    {
      role: "Asset Manager",
      permlevel: 1,
      read: true,
      write: true,
    },
    {
      role: "Site Staff",
      permlevel: 0,
      read: true,
      write: true,
      create: true,
      ifOwner: true,
    },
    {
      role: "Site Staff",
      permlevel: 1,
      read: true,
      write: false,
    },
  ],
};

describe("Permission evaluate() engine (M1-T07, §4.4)", () => {
  it("enforces role × action × docstatus × ifOwner × userPermission across 1500 random samples", () => {
    const roleArb = fc.subarray(["Asset Manager", "Site Staff", "Guest", "Unknown Role"]);
    const actionArb = fc.constantFrom<PermissionAction>(...PERMISSION_ACTIONS);
    const docstatusArb = fc.constantFrom<DocStatus>(
      DOCSTATUS.DRAFT,
      DOCSTATUS.SUBMITTED,
      DOCSTATUS.CANCELLED,
    );
    const ownerArb = fc.constantFrom("u-1", "u-2");
    const siteArb = fc.constantFrom<string | null>("site-a", "site-b", null);
    const restrictedArb = fc.boolean();
    const applyToEmptyArb = fc.boolean();

    fc.assert(
      fc.property(
        roleArb,
        actionArb,
        docstatusArb,
        ownerArb,
        siteArb,
        restrictedArb,
        applyToEmptyArb,
        (roles, action, docstatus, docOwner, docSite, restrictedToSiteA, applyToEmpty) => {
          const user: PermissionUserContext = {
            userId: "u-1",
            roles,
            userPermissions: restrictedToSiteA
              ? [{ allowDoctype: "Site", allowedValues: ["site-a"], applyToEmpty }]
              : [],
          };
          const doc: PermissionDocContext = {
            ownerId: docOwner,
            docstatus,
            links: { siteId: docSite, companyId: "comp-1" },
          };

          const result = evaluate(user, SAMPLE_DOCTYPE, doc, action);

          // Invariant 1: No matching role rule for (permlevel=0, action) => NEVER allowed
          const hasAnyMatchingRoleRule = SAMPLE_DOCTYPE.permissions.some(
            (rule) => rule.permlevel === 0 && roles.includes(rule.role) && rule[action] === true,
          );
          if (!hasAnyMatchingRoleRule) {
            expect(result.allowed).toBe(false);
          }

          // Invariant 2: User restricted to site-a can NEVER access site-b
          if (restrictedToSiteA && docSite === "site-b" && action !== "create") {
            expect(result.allowed).toBe(false);
          }

          // Invariant 3: Empty site allowed iff applyToEmpty !== false (when restricted)
          if (restrictedToSiteA && docSite === null && !applyToEmpty && action !== "create") {
            expect(result.allowed).toBe(false);
          }

          // Invariant 4: Only Site Staff (ifOwner) cannot access doc owned by u-2
          if (
            roles.includes("Site Staff") &&
            !roles.includes("Asset Manager") &&
            docOwner !== "u-1" &&
            action !== "create"
          ) {
            expect(result.allowed).toBe(false);
          }

          // Invariant 5: Docstatus guards
          if (action === "submit" && docstatus !== DOCSTATUS.DRAFT) {
            expect(result.allowed).toBe(false);
          }
          if (action === "cancel" && docstatus !== DOCSTATUS.SUBMITTED) {
            expect(result.allowed).toBe(false);
          }
          if (action === "amend" && docstatus !== DOCSTATUS.CANCELLED) {
            expect(result.allowed).toBe(false);
          }
          if (action === "delete" && docstatus !== DOCSTATUS.DRAFT) {
            expect(result.allowed).toBe(false);
          }
        },
      ),
      { numRuns: 1500 },
    );
  });

  it("computes per-document permission flags and field-level permlevel visibility/readonly", () => {
    const staff: PermissionUserContext = {
      userId: "u-1",
      roles: ["Site Staff"],
      userPermissions: [{ allowDoctype: "Site", allowedValues: ["site-a"] }],
    };

    const ownDraft: PermissionDocContext = {
      ownerId: "u-1",
      docstatus: DOCSTATUS.DRAFT,
      links: { siteId: "site-a" },
    };

    expect(computeDocumentPermissions(staff, SAMPLE_DOCTYPE, ownDraft)).toEqual({
      can_read: true,
      can_write: true,
      can_submit: false,
      can_cancel: false,
      can_amend: false,
      can_delete: false,
    });

    expect(computeCollectionPermissions(staff, SAMPLE_DOCTYPE)).toEqual({ can_create: true });

    // Permlevel 1: Site Staff has read=true, write=false => visible but readOnly
    expect(evaluateFieldAccess(staff, SAMPLE_DOCTYPE, 1)).toEqual({
      canRead: true,
      canWrite: false,
    });

    // Permlevel 2: No rule => hidden & not writable
    expect(evaluateFieldAccess(staff, SAMPLE_DOCTYPE, 2)).toEqual({
      canRead: false,
      canWrite: false,
    });
  });
});
