export { prepareBalancedGlEntries } from "./accounting/gl.js";
export type { GlEntryInput, NormalizedGlEntry } from "./accounting/gl.js";
export { computeFieldDiff } from "./audit/diff.js";
export type { FieldDiffEntry, FieldDiffMap } from "./audit/diff.js";
export {
  explainDomainError,
  extractMentions,
  translateNaturalLanguageToFilter,
} from "./copilot/assistant.js";
export type { CopilotFilterSuggestion } from "./copilot/assistant.js";
export { MoneyDecimal, roundHalfUp, toDecimal, toDecimalString } from "./decimal.js";
export type { DecimalInput } from "./decimal.js";
export { formatVnd, validateVnTaxId } from "./localization/vn.js";
export type { EInvoiceAdapter, EInvoicePayload, VnTaxIdValidation } from "./localization/vn.js";
export { generateDepreciationSchedule } from "./depreciation/engine.js";
export type {
  DepreciationMethod,
  DepreciationScheduleInput,
  DepreciationScheduleRow,
} from "./depreciation/engine.js";
export { DOMAIN_ERROR_CODES, DomainError } from "./errors.js";
export type { DomainErrorCode } from "./errors.js";
export { LifecycleEngine } from "./lifecycle/engine.js";
export type {
  LifecycleDocument,
  LifecycleEngineOptions,
  LifecycleFieldRule,
  LifecycleHooks,
  LifecycleMeta,
  LifecycleStore,
  LinkedDocumentRef,
  OutboxDomainEvent,
} from "./lifecycle/engine.js";
export {
  DOCSTATUS,
  DOCSTATUS_ACTIONS,
  DOCSTATUS_TRANSITIONS,
  canTransition,
} from "./lifecycle/transitions.js";
export type {
  DocStatus,
  DocStatusAction,
  TransitionCheckResult,
  TransitionRule,
} from "./lifecycle/transitions.js";
export { buildAmendmentName, formatSeriesName, parseNamingPattern } from "./naming/pattern.js";
export type { NamingPatternContext, ParsedNamingPattern } from "./naming/pattern.js";
export {
  assertWithinAllowance,
  buildPurchaseOrderApprovalWorkflow,
  computeProgressPercent,
  mapDocument,
} from "./orders/mapper.js";
export type {
  MappedTargetDoc,
  MappedTargetLine,
  OrderDocType,
  SourceOrderDoc,
  SourceOrderLine,
} from "./orders/mapper.js";
export {
  PERMISSION_ACTIONS,
  computeCollectionPermissions,
  computeDocumentPermissions,
  evaluate,
  evaluateFieldAccess,
} from "./permissions/evaluate.js";
export type {
  DocLinkFieldMeta,
  DocumentPermissionsDto,
  PermissionAction,
  PermissionDecision,
  PermissionDocContext,
  PermissionDocTypeMeta,
  PermissionUserContext,
  RolePermissionRule,
  UserPermissionConstraint,
} from "./permissions/evaluate.js";
export {
  allocatePaymentAutomatically,
  calculateExchangeGainLoss,
  classifyAgingBucket,
} from "./payments/allocation.js";
export type {
  AgingBucketKey,
  AllocationLine,
  ExchangeGainLossResult,
  OpenInvoiceForAllocation,
  PaymentAllocationResult,
} from "./payments/allocation.js";
export { parseBankStatementCsv, suggestBankMatches } from "./payments/bank-csv.js";
export type {
  BankCsvDryRunResult,
  BankCsvRowError,
  MatchCandidate,
  MatchSuggestion,
  ParsedBankCsvRow,
} from "./payments/bank-csv.js";
export { evaluatePricingRules } from "./pricing/rules.js";
export type {
  PricingContext,
  PricingEvaluationResult,
  PricingRuleDef,
  PricingRuleExplanation,
} from "./pricing/rules.js";
export { EMPTY_STOCK_STATE, applyStockMovement, replayStockTimeline } from "./stock/valuation.js";
export type {
  ComputedStockEntry,
  FifoLayer,
  StockMovementInput,
  StockTimelineResult,
  StockValuationState,
  ValuationMethod,
} from "./stock/valuation.js";
export { calculateInvoiceTaxes } from "./tax/engine.js";
export type {
  ComputedTaxItem,
  ComputedTaxRow,
  TaxCalculationInput,
  TaxCalculationResult,
  TaxChargeType,
  TaxItemInput,
  TaxRowInput,
} from "./tax/engine.js";
export { evaluateWorkflowTransition, getAvailableWorkflowActions } from "./workflow/machine.js";
export type {
  WorkflowDefinition,
  WorkflowEvaluationInput,
  WorkflowEvaluationResult,
  WorkflowGuardContext,
  WorkflowStateDef,
  WorkflowTransitionDef,
} from "./workflow/machine.js";
