import type { DocStatus } from "../lifecycle/transitions.js";

export interface WorkflowStateDef {
  readonly name: string;
  readonly docstatus: DocStatus;
  readonly isTerminal?: boolean;
}

export interface WorkflowGuardContext {
  readonly actorId: string;
  readonly actorRoles: readonly string[];
  readonly documentOwnerId: string;
  readonly document: Readonly<Record<string, unknown>>;
}

export interface WorkflowTransitionDef {
  readonly from: string;
  readonly action: string;
  readonly to: string;
  readonly allowedRoles: readonly string[];
  readonly disallowSelfApproval?: boolean;
  readonly guard?: (ctx: WorkflowGuardContext) => boolean;
}

export interface WorkflowDefinition {
  readonly id: string;
  readonly doctype: string;
  readonly initialState: string;
  readonly states: readonly WorkflowStateDef[];
  readonly transitions: readonly WorkflowTransitionDef[];
}

export interface WorkflowEvaluationInput extends WorkflowGuardContext {
  readonly currentState: string;
  readonly action: string;
}

export interface WorkflowEvaluationResult {
  readonly allowed: boolean;
  readonly nextState: string | null;
  readonly nextDocstatus: DocStatus | null;
  readonly reason: string;
}

export function evaluateWorkflowTransition(
  def: WorkflowDefinition,
  input: WorkflowEvaluationInput,
): WorkflowEvaluationResult {
  const transition = def.transitions.find(
    (t) => t.from === input.currentState && t.action === input.action,
  );

  if (!transition) {
    return {
      allowed: false,
      nextState: null,
      nextDocstatus: null,
      reason: `Không thể thực hiện hành động "${input.action}" từ trạng thái "${input.currentState}".`,
    };
  }

  const hasRole = transition.allowedRoles.some((role) => input.actorRoles.includes(role));
  if (!hasRole) {
    return {
      allowed: false,
      nextState: null,
      nextDocstatus: null,
      reason: `Vai trò hiện tại không có quyền thực hiện "${input.action}".`,
    };
  }

  if (transition.disallowSelfApproval === true && input.actorId === input.documentOwnerId) {
    return {
      allowed: false,
      nextState: null,
      nextDocstatus: null,
      reason: "Người tạo chứng từ không được tự phê duyệt.",
    };
  }

  if (transition.guard && !transition.guard(input)) {
    return {
      allowed: false,
      nextState: null,
      nextDocstatus: null,
      reason: `Điều kiện chuyển trạng thái cho "${input.action}" không thỏa mãn.`,
    };
  }

  const targetState = def.states.find((s) => s.name === transition.to);
  if (!targetState) {
    return {
      allowed: false,
      nextState: null,
      nextDocstatus: null,
      reason: `Trạng thái đích "${transition.to}" không tồn tại trong định nghĩa workflow.`,
    };
  }

  return {
    allowed: true,
    nextState: targetState.name,
    nextDocstatus: targetState.docstatus,
    reason: "Hợp lệ.",
  };
}

export function getAvailableWorkflowActions(
  def: WorkflowDefinition,
  input: Omit<WorkflowEvaluationInput, "action">,
): readonly string[] {
  return def.transitions
    .filter((t) => t.from === input.currentState)
    .filter((t) => evaluateWorkflowTransition(def, { ...input, action: t.action }).allowed)
    .map((t) => t.action);
}
