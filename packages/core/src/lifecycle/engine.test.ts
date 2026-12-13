import { describe, expect, it } from "vitest";
import { DomainError } from "../errors.js";
import {
  LifecycleEngine,
  type LifecycleDocument,
  type LifecycleHooks,
  type LifecycleMeta,
  type LifecycleStore,
} from "./engine.js";
import { DOCSTATUS } from "./transitions.js";

interface SampleDoc extends LifecycleDocument {
  customer: string;
  remarks: string;
  internal_token?: string;
}

const SAMPLE_META: LifecycleMeta = {
  doctype: "Sales Invoice",
  isSubmittable: true,
  fields: [
    { fieldname: "customer", allowOnSubmit: false, noCopy: false },
    { fieldname: "remarks", allowOnSubmit: true, noCopy: false },
    { fieldname: "internal_token", allowOnSubmit: false, noCopy: true },
  ],
};

function createMemoryStore(): LifecycleStore<SampleDoc, { actor: string }> {
  const docs = new Map<string, SampleDoc>();
  return {
    async findById(id) {
      return docs.get(id) ?? null;
    },
    async save(doc) {
      const stored: SampleDoc = { ...doc, version: doc.version + 1 };
      docs.set(stored.id, stored);
      return stored;
    },
  };
}

describe("LifecycleEngine (M1-T04, §4.2)", () => {
  it("executes save, submit, and cancel hooks in exact §4.2 order", async () => {
    const order: string[] = [];
    const outboxEvents: string[] = [];
    const hooks: LifecycleHooks<SampleDoc, { actor: string }> = {
      before_validate: () => {
        order.push("before_validate");
      },
      validate: () => {
        order.push("validate");
      },
      before_save: () => {
        order.push("before_save");
      },
      on_update: () => {
        order.push("on_update");
      },
      before_submit: () => {
        order.push("before_submit");
      },
      on_submit: () => {
        order.push("on_submit");
      },
      before_cancel: () => {
        order.push("before_cancel");
      },
      on_cancel: () => {
        order.push("on_cancel");
      },
    };

    const engine = new LifecycleEngine<SampleDoc, { actor: string }>({
      meta: SAMPLE_META,
      store: createMemoryStore(),
      hooks,
      emitOutbox: (ev) => {
        order.push(`outbox:${ev.event}`);
        outboxEvents.push(ev.event);
      },
    });

    const draft = await engine.save(
      {
        id: "doc-1",
        name: "SINV-2026-00001",
        docstatus: DOCSTATUS.DRAFT,
        version: 0,
        amendedFrom: null,
        customer: "Acme",
        remarks: "Initial",
        internal_token: "secret-once",
      },
      { actor: "u1" },
    );

    expect(order).toEqual([
      "before_validate",
      "validate",
      "before_save",
      "on_update",
      "outbox:after_save",
    ]);

    order.length = 0;
    const submitted = await engine.submit(draft.id, { actor: "u1" });
    expect(submitted.docstatus).toBe(DOCSTATUS.SUBMITTED);
    expect(order).toEqual(["validate", "before_submit", "on_submit", "outbox:after_submit"]);

    order.length = 0;
    const cancelled = await engine.cancel(submitted.id, { actor: "u1" });
    expect(cancelled.docstatus).toBe(DOCSTATUS.CANCELLED);
    expect(order).toEqual(["before_cancel", "on_cancel"]);
    expect(outboxEvents).toEqual(["after_save", "after_submit"]);
  });

  it("blocks edits on submitted doc except allowOnSubmit fields (DOCSTATUS_INVALID)", async () => {
    const engine = new LifecycleEngine<SampleDoc, { actor: string }>({
      meta: SAMPLE_META,
      store: createMemoryStore(),
    });

    const draft = await engine.save(
      {
        id: "doc-2",
        name: "SINV-2026-00002",
        docstatus: DOCSTATUS.DRAFT,
        version: 0,
        amendedFrom: null,
        customer: "Acme",
        remarks: "Before",
      },
      { actor: "u1" },
    );
    await engine.submit(draft.id, { actor: "u1" });

    // Editing allowOnSubmit field succeeds
    const updated = await engine.updateAfterSubmit(
      draft.id,
      { remarks: "Updated note after submit" },
      { actor: "u1" },
    );
    expect(updated.remarks).toBe("Updated note after submit");

    // Editing non-allowOnSubmit field throws DOCSTATUS_INVALID
    await expect(
      engine.updateAfterSubmit(draft.id, { customer: "Other" }, { actor: "u1" }),
    ).rejects.toMatchObject({
      name: "DomainError",
      code: "DOCSTATUS_INVALID",
    });
  });

  it("amends cancelled docs with -1, -2 suffix, sets amendedFrom, and strips noCopy fields", async () => {
    const engine = new LifecycleEngine<SampleDoc, { actor: string }>({
      meta: SAMPLE_META,
      store: createMemoryStore(),
    });

    const d1 = await engine.save(
      {
        id: "doc-3",
        name: "SINV-2026-00003",
        docstatus: DOCSTATUS.DRAFT,
        version: 0,
        amendedFrom: null,
        customer: "Acme",
        remarks: "Note",
        internal_token: "do-not-copy",
      },
      { actor: "u1" },
    );
    await engine.submit(d1.id, { actor: "u1" });
    await engine.cancel(d1.id, { actor: "u1" });

    const amend1 = await engine.amend(d1.id, "doc-3-a1", { actor: "u1" });
    expect(amend1.name).toBe("SINV-2026-00003-1");
    expect(amend1.docstatus).toBe(DOCSTATUS.DRAFT);
    expect(amend1.amendedFrom).toBe("SINV-2026-00003");
    expect(amend1.internal_token).toBeUndefined();
    expect(amend1.customer).toBe("Acme");

    await engine.submit(amend1.id, { actor: "u1" });
    await engine.cancel(amend1.id, { actor: "u1" });

    const amend2 = await engine.amend(amend1.id, "doc-3-a2", { actor: "u1" });
    expect(amend2.name).toBe("SINV-2026-00003-2");
    expect(amend2.amendedFrom).toBe("SINV-2026-00003-1");
  });

  it("blocks cancel with LINKED_DOCUMENTS when active submitted documents reference it", async () => {
    const engine = new LifecycleEngine<SampleDoc, { actor: string }>({
      meta: SAMPLE_META,
      store: createMemoryStore(),
      checkLinkedDocuments: () => [{ doctype: "Payment Entry", id: "pe-1", name: "PE-2026-00001" }],
    });

    const d = await engine.save(
      {
        id: "doc-4",
        name: "SINV-2026-00004",
        docstatus: DOCSTATUS.DRAFT,
        version: 0,
        amendedFrom: null,
        customer: "Acme",
        remarks: "",
      },
      { actor: "u1" },
    );
    await engine.submit(d.id, { actor: "u1" });

    await expect(engine.cancel(d.id, { actor: "u1" })).rejects.toSatisfy(
      (err: unknown) => err instanceof DomainError && err.code === "LINKED_DOCUMENTS",
    );
  });
});
