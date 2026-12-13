import { DomainError } from "../errors.js";
import { buildAmendmentName } from "../naming/pattern.js";
import { canTransition, DOCSTATUS, type DocStatus, type DocStatusAction } from "./transitions.js";

export interface LifecycleDocument {
  readonly id: string;
  readonly name: string;
  readonly docstatus: DocStatus;
  readonly version: number;
  readonly amendedFrom: string | null;
}

export interface LifecycleFieldRule {
  readonly fieldname: string;
  readonly allowOnSubmit?: boolean;
  readonly noCopy?: boolean;
}

export interface LifecycleMeta {
  readonly doctype: string;
  readonly isSubmittable: boolean;
  readonly fields: readonly LifecycleFieldRule[];
}

export interface LinkedDocumentRef {
  readonly doctype: string;
  readonly id: string;
  readonly name: string;
}

export interface OutboxDomainEvent<TDoc extends LifecycleDocument> {
  readonly event: "after_save" | "after_submit";
  readonly doctype: string;
  readonly documentId: string;
  readonly document: TDoc;
}

export interface LifecycleHooks<TDoc extends LifecycleDocument, TContext> {
  before_validate?: (doc: TDoc, ctx: TContext) => Promise<void> | void;
  validate?: (doc: TDoc, ctx: TContext) => Promise<void> | void;
  before_save?: (doc: TDoc, ctx: TContext) => Promise<void> | void;
  on_update?: (doc: TDoc, ctx: TContext) => Promise<void> | void;
  before_submit?: (doc: TDoc, ctx: TContext) => Promise<void> | void;
  on_submit?: (doc: TDoc, ctx: TContext) => Promise<void> | void;
  before_cancel?: (doc: TDoc, ctx: TContext) => Promise<void> | void;
  on_cancel?: (doc: TDoc, ctx: TContext) => Promise<void> | void;
}

export interface LifecycleStore<TDoc extends LifecycleDocument, TContext> {
  findById(id: string, ctx: TContext): Promise<TDoc | null>;
  save(doc: TDoc, ctx: TContext): Promise<TDoc>;
}

export interface LifecycleEngineOptions<TDoc extends LifecycleDocument, TContext> {
  readonly meta: LifecycleMeta;
  readonly store: LifecycleStore<TDoc, TContext>;
  readonly hooks?: LifecycleHooks<TDoc, TContext>;
  readonly emitOutbox?: (event: OutboxDomainEvent<TDoc>, ctx: TContext) => Promise<void> | void;
  readonly checkLinkedDocuments?: (
    doc: TDoc,
    ctx: TContext,
  ) => Promise<readonly LinkedDocumentRef[]> | readonly LinkedDocumentRef[];
  readonly checkPermission?: (
    action: DocStatusAction,
    doc: TDoc,
    ctx: TContext,
  ) => Promise<{ allowed: boolean; reason?: string }> | { allowed: boolean; reason?: string };
}

export class LifecycleEngine<TDoc extends LifecycleDocument, TContext> {
  private readonly meta: LifecycleMeta;
  private readonly store: LifecycleStore<TDoc, TContext>;
  private readonly hooks: LifecycleHooks<TDoc, TContext>;
  private readonly emitOutbox?: LifecycleEngineOptions<TDoc, TContext>["emitOutbox"];
  private readonly checkLinkedDocuments?: LifecycleEngineOptions<
    TDoc,
    TContext
  >["checkLinkedDocuments"];
  private readonly checkPermission?: LifecycleEngineOptions<TDoc, TContext>["checkPermission"];

  constructor(options: LifecycleEngineOptions<TDoc, TContext>) {
    this.meta = options.meta;
    this.store = options.store;
    this.hooks = options.hooks ?? {};
    this.emitOutbox = options.emitOutbox;
    this.checkLinkedDocuments = options.checkLinkedDocuments;
    this.checkPermission = options.checkPermission;
  }

  private async assertPermission(action: DocStatusAction, doc: TDoc, ctx: TContext): Promise<void> {
    if (!this.checkPermission) return;
    const res = await this.checkPermission(action, doc, ctx);
    if (!res.allowed) {
      throw new DomainError("FORBIDDEN", res.reason ?? "Không có quyền thực hiện thao tác này.");
    }
  }

  private assertTransition(doc: TDoc, action: DocStatusAction): DocStatus {
    const check = canTransition(doc.docstatus, action, this.meta.isSubmittable);
    if (!check.allowed || check.nextDocstatus === null) {
      throw new DomainError(
        "DOCSTATUS_INVALID",
        check.reason ?? "Trạng thái chứng từ không cho phép thao tác này.",
      );
    }
    return check.nextDocstatus;
  }

  private async loadOrThrow(id: string, ctx: TContext): Promise<TDoc> {
    const existing = await this.store.findById(id, ctx);
    if (!existing) {
      throw new DomainError("NOT_FOUND", `Không tìm thấy chứng từ ${this.meta.doctype} (${id}).`);
    }
    return existing;
  }

  async save(doc: TDoc, ctx: TContext): Promise<TDoc> {
    await this.assertPermission("save", doc, ctx);
    this.assertTransition(doc, "save");

    await this.hooks.before_validate?.(doc, ctx);
    await this.hooks.validate?.(doc, ctx);
    await this.hooks.before_save?.(doc, ctx);

    const saved = await this.store.save(doc, ctx);
    await this.hooks.on_update?.(saved, ctx);
    await this.emitOutbox?.(
      { event: "after_save", doctype: this.meta.doctype, documentId: saved.id, document: saved },
      ctx,
    );
    return saved;
  }

  async updateAfterSubmit(
    id: string,
    patch: Partial<Omit<TDoc, keyof LifecycleDocument>>,
    ctx: TContext,
  ): Promise<TDoc> {
    const existing = await this.loadOrThrow(id, ctx);
    await this.assertPermission("update_after_submit", existing, ctx);
    this.assertTransition(existing, "update_after_submit");

    const allowedSet = new Set(
      this.meta.fields.filter((f) => f.allowOnSubmit === true).map((f) => f.fieldname),
    );
    const forbiddenFields: string[] = [];
    for (const key of Object.keys(patch)) {
      if (!allowedSet.has(key)) {
        forbiddenFields.push(key);
      }
    }
    if (forbiddenFields.length > 0) {
      throw new DomainError(
        "DOCSTATUS_INVALID",
        `Không thể sửa trường sau khi đã ghi sổ: ${forbiddenFields.join(", ")}.`,
        {
          fields: Object.fromEntries(
            forbiddenFields.map((f) => [f, ["Trường này không cho phép sửa sau khi đã ghi sổ."]]),
          ),
        },
      );
    }

    const updated: TDoc = { ...existing, ...patch };
    await this.hooks.validate?.(updated, ctx);
    const saved = await this.store.save(updated, ctx);
    await this.hooks.on_update?.(saved, ctx);
    return saved;
  }

  async submit(id: string, ctx: TContext): Promise<TDoc> {
    const existing = await this.loadOrThrow(id, ctx);
    await this.assertPermission("submit", existing, ctx);
    const nextStatus = this.assertTransition(existing, "submit");

    await this.hooks.validate?.(existing, ctx);
    await this.hooks.before_submit?.(existing, ctx);

    const submitted = await this.store.save({ ...existing, docstatus: nextStatus }, ctx);
    await this.hooks.on_submit?.(submitted, ctx);
    await this.emitOutbox?.(
      {
        event: "after_submit",
        doctype: this.meta.doctype,
        documentId: submitted.id,
        document: submitted,
      },
      ctx,
    );
    return submitted;
  }

  async cancel(id: string, ctx: TContext): Promise<TDoc> {
    const existing = await this.loadOrThrow(id, ctx);
    await this.assertPermission("cancel", existing, ctx);
    const nextStatus = this.assertTransition(existing, "cancel");

    await this.hooks.before_cancel?.(existing, ctx);

    if (this.checkLinkedDocuments) {
      const linked = await this.checkLinkedDocuments(existing, ctx);
      if (linked.length > 0) {
        const names = linked.map((l) => `${l.doctype} (${l.name})`).join(", ");
        throw new DomainError(
          "LINKED_DOCUMENTS",
          `Không thể hủy chứng từ do đang được tham chiếu bởi: ${names}.`,
          { details: linked },
        );
      }
    }

    const cancelled = await this.store.save({ ...existing, docstatus: nextStatus }, ctx);
    await this.hooks.on_cancel?.(cancelled, ctx);
    return cancelled;
  }

  async amend(sourceId: string, newId: string, ctx: TContext): Promise<TDoc> {
    const source = await this.loadOrThrow(sourceId, ctx);
    await this.assertPermission("amend", source, ctx);
    this.assertTransition(source, "amend");

    const noCopyFields = new Set(
      this.meta.fields.filter((f) => f.noCopy === true).map((f) => f.fieldname),
    );

    const clonedRecord = Object.fromEntries(
      Object.entries(source).filter(([key]) => !noCopyFields.has(key)),
    );

    const amendedName = buildAmendmentName(source.name, source.amendedFrom !== null);
    const amendedDoc = {
      ...clonedRecord,
      id: newId,
      name: amendedName,
      docstatus: DOCSTATUS.DRAFT,
      version: 0,
      amendedFrom: source.name,
    } as TDoc;

    return this.save(amendedDoc, ctx);
  }
}
