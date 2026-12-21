import {
  ApprovalKind,
  type ApprovalOption,
  type PendingApproval,
  type PendingElicitation,
  type PendingUserInput,
  type UserInputAnswers,
} from '../model/index.js';
import * as m from '../paraglide/messages.js';
import type { InteractionActionIcon } from '@ririv/icons';
import { describeApprovalPermissions } from './approvalPermissions.js';

// 只决定图标，不改变服务端的操作标识或授权范围。
function approvalActionIcon(option: ApprovalOption, offersDecline: boolean): InteractionActionIcon {
  if (option.intent === 'approve') {
    if (option.id === 'strictTurn' || option.id === 'acceptWithExecpolicyAmendment')
      return 'shield-check';
    if (option.id === 'session' || option.id === 'acceptForSession') return 'check-check';
    if (option.id.startsWith('network:allow:')) return 'globe';
    return 'check';
  }
  if (option.id.startsWith('network:deny:')) return 'ban';
  if (option.id === 'cancel' && offersDecline) return 'stop';
  return 'close';
}

export function describeApproval(approval: PendingApproval) {
  const permissions = approval.kind === ApprovalKind.Permissions;
  const title =
    approval.title ?? (permissions ? m.approval_permissions_title() : m.approval_title());
  const options: ApprovalOption[] = approval.options?.length
    ? approval.options
    : [
        { id: 'decline', label: m.approval_deny(), intent: 'deny' },
        {
          id: 'accept',
          label: permissions ? m.approval_allow_turn() : m.approval_allow(),
          intent: 'approve',
        },
      ];
  const offersDecline = options.some(({ id }) => id === 'decline');
  return {
    title,
    options: options.map((option) => ({
      ...option,
      icon: approvalActionIcon(option, offersDecline),
    })),
    permissions: describeApprovalPermissions(approval.permissionRules ?? []),
    execution: approvalExecution(approval),
  };
}

function approvalExecution(approval: PendingApproval) {
  // 额外权限不是命令审批；cwd 不是申请的访问路径。
  return approval.kind === ApprovalKind.Permissions
    ? null
    : {
        command: approval.displayCommand ?? approval.command,
        launchCommand: approval.displayCommand === undefined ? undefined : approval.command,
        cwd: approval.cwd,
        // unknown 只是命令正文的片段，不重复放入详情。
        actions: (approval.commandActions ?? []).filter((action) => action.type !== 'unknown'),
      };
}

/** Compose 审批卡的摘要；完整命令由独立的命令区展示。 */
export function describeFloatingApprovalSummary(approval: PendingApproval): string[] {
  return [
    approval.reason,
    approval.networkHost && m.approval_network({ host: approval.networkHost }),
    approval.grantRoot && m.approval_grant_root({ path: approval.grantRoot }),
  ].filter((line): line is string => Boolean(line?.trim()));
}

export function encodeUserInput(pending: PendingUserInput, answers: UserInputAnswers) {
  return JSON.stringify({
    answers: Object.fromEntries(
      pending.questions.map((q) => {
        const answer = answers[q.id];
        const selected = answer?.selected[0];
        const note = answer?.other.trim();
        const values =
          q.options?.some((option) => option.label === selected) && selected !== undefined
            ? [selected]
            : [];
        if (note) values.push(`user_note: ${note}`);
        return [q.id, { answers: values }];
      }),
    ),
  });
}

export type ElicitationValues = Record<string, unknown>;

export function elicitationNumericPresentation(type: 'integer' | 'number') {
  return type === 'integer'
    ? {
        placeholder: m.chat_mcp_elicitation_integer_hint(),
        invalidMessage: m.chat_mcp_elicitation_integer_error(),
      }
    : {
        placeholder: m.chat_mcp_elicitation_number_hint(),
        invalidMessage: m.chat_mcp_elicitation_number_error(),
      };
}

export function parseElicitationNumber(input: string, type: 'integer' | 'number'): number | null {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(input)) return null;
  const number = Number(input);
  return Number.isFinite(number) && (type === 'number' || Number.isInteger(number)) ? number : null;
}

export function elicitationOptions(schema: Record<string, unknown>) {
  if (Array.isArray(schema.enum))
    return schema.enum.map((value) => ({ value: String(value), label: String(value) }));
  const options = schema.anyOf ?? schema.oneOf;
  if (!Array.isArray(options)) return [];
  return options.map((entry) => {
    const option = entry as Record<string, unknown>;
    const value = String(option.const ?? option.title ?? '');
    return { value, label: String(option.title ?? value) };
  });
}

export function isElicitationFormValid(pending: PendingElicitation, values: ElicitationValues) {
  return parseElicitationContent(pending, values) !== null;
}

export function encodeElicitation(pending: PendingElicitation, values: ElicitationValues) {
  const content = parseElicitationContent(pending, values);
  if (content === null) throw new Error('MCP 表单有未填写的必填项或无效值');
  return content;
}

function parseElicitationContent(pending: PendingElicitation, values: ElicitationValues) {
  if (pending.mode === 'url') return {};
  const required = new Set(pending.schema?.required ?? []);
  const entries: [string, string | number | boolean | string[]][] = [];
  for (const [name, schemaValue] of Object.entries(pending.schema?.properties ?? {})) {
    const schema = schemaValue as Record<string, unknown>;
    const value = values[name];
    if (schema.type === 'number' || schema.type === 'integer') {
      if (value !== undefined && typeof value !== 'string') return null;
      const input = value?.trim();
      if (!input) {
        if (required.has(name)) return null;
        continue;
      }
      const number = parseElicitationNumber(input, schema.type);
      if (number === null) return null;
      entries.push([name, number]);
    } else if (schema.type === 'boolean') {
      if (value !== undefined && typeof value !== 'boolean') return null;
      // 开关默认值为 false；必填并不意味着用户必须开启开关。
      entries.push([name, value === true]);
    } else if (schema.type === 'array') {
      if (value !== undefined && !Array.isArray(value)) return null;
      const selection = value ?? [];
      const options = schema.items ? elicitationOptions(schema.items as Record<string, unknown>) : [];
      if (
        (required.has(name) && selection.length === 0) ||
        selection.some((selected) => !options.some((option) => option.value === selected))
      ) return null;
      entries.push([name, selection]);
    } else {
      if (value !== undefined && typeof value !== 'string') return null;
      const options = elicitationOptions(schema);
      const input = value ?? (options.length || schema.default === undefined ? undefined : String(schema.default));
      if (required.has(name) && !input?.trim()) return null;
      if (options.length && input && !options.some((option) => option.value === input)) return null;
      if (input !== undefined && (!options.length || input !== '')) entries.push([name, input]);
    }
  }
  return Object.fromEntries(entries);
}
