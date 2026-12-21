import { readDisplayCommand } from './command-presentation';
import type {
  AppServerAdditionalPermissionProfile,
  AppServerCommandExecutionRequestApprovalParams,
  AppServerClientToolCallParams,
  AppServerClientToolCallResponse,
  AppServerFileChangeApprovalDecision,
  AppServerFileChangeRequestApprovalParams,
  AppServerMcpServerElicitationRequestParams,
  AppServerPermissionGrantScope,
  AppServerPermissionsRequestApprovalParams,
  AppServerPermissionsRequestApprovalResponse,
} from '@ririv/codex-api';
import { toElicitationRequest } from '@ririv/codex-api-adapter';
import * as m from '$lib/paraglide/messages.js';
import type { JsonRpcId, JsonRpcRequest } from '@ririv/codex-api/jsonrpc';
import { normalizeJsonRpcId } from '@ririv/codex-api/jsonrpc';
import {
  ApprovalKind,
  type ApprovalOption,
  type ApprovalPermissionRule,
  type PendingApproval,
  type PendingElicitation,
} from '@ririv/agent-ui';
import {
  pendingApprovals,
  pendingElicitations,
  pendingKey,
  pendingUserInputs,
  type PendingApprovalEntry,
} from './pending';
import {
  recordPendingUserInput,
  enqueuePendingInteraction,
  hasPendingInteraction,
} from './root-client';
import { CALL_APP_UI_TOOL, handleAppUiToolCall } from './app-ui-tools';
import { flushConversationFrame } from './notifications/conversation';

type SendRaw = (payload: string) => void;

function protocolString(value: unknown, field: string, fallback: string): string {
  if (value === null || value === undefined) return fallback;
  if (typeof value !== 'string') throw new TypeError(`${field} 必须是字符串`);
  return value;
}

function permissionRules(
  profile:
    | AppServerAdditionalPermissionProfile
    | AppServerPermissionsRequestApprovalParams['permissions']
    | null
    | undefined,
): ApprovalPermissionRule[] {
  const rules: ApprovalPermissionRule[] = [];
  if (profile?.network?.enabled !== null && profile?.network?.enabled !== undefined) {
    rules.push({ type: 'network', enabled: profile.network.enabled });
  }
  // 上游会同时填充旧 read/write 和 entries；只使用 entries，避免重复计数。
  for (const { path, access } of profile?.fileSystem?.entries ?? []) {
    let target: string;
    switch (path.type) {
      case 'path':
        target = path.path;
        break;
      case 'glob_pattern':
        target = m.approval_permission_target_glob({ pattern: path.pattern });
        break;
      case 'special': {
        const value = path.value;
        switch (value.kind) {
          case 'root':
            target = '/';
            break;
          case 'minimal':
            target = m.approval_permission_target_minimal();
            break;
          case 'project_roots':
            target = value.subpath
              ? m.approval_permission_target_project_subpath({ path: value.subpath })
              : m.approval_permission_target_project_roots();
            break;
          case 'tmpdir':
            target = 'TMPDIR';
            break;
          case 'slash_tmp':
            target = '/tmp';
            break;
          case 'unknown':
            target = m.approval_permission_target_unknown({
              path: value.subpath ? `${value.path}/${value.subpath}` : value.path,
            });
            break;
        }
        break;
      }
    }
    rules.push({ type: 'fileSystem', access, target });
  }
  return rules;
}

function approvalOptionsFromResponses(
  responses: Record<string, unknown>,
  labels: Record<string, string>,
  intents: Record<string, ApprovalOption['intent']>,
  codes: Record<string, string> = {},
): ApprovalOption[] {
  return Object.keys(responses).map((id) => ({
    id,
    label: labels[id] ?? id,
    ...(codes[id] ? { code: codes[id] } : {}),
    intent: intents[id] ?? 'approve',
  }));
}

function buildCommandApproval(params: AppServerCommandExecutionRequestApprovalParams) {
  const available = params.availableDecisions ?? ['accept', 'decline', 'cancel'];
  const responses: Record<string, unknown> = {};
  const labels: Record<string, string> = {};
  const intents: Record<string, ApprovalOption['intent']> = {};
  const codes: Record<string, string> = {};

  available.forEach((decision) => {
    if (decision === 'accept') {
      responses.accept = { decision };
      labels.accept = params.networkApprovalContext
        ? m.approval_allow_once()
        : m.approval_allow_command();
      intents.accept = 'approve';
    } else if (decision === 'acceptForSession') {
      responses.acceptForSession = { decision };
      labels.acceptForSession = params.networkApprovalContext
        ? m.approval_allow_host_for_session()
        : params.additionalPermissions
          ? m.approval_allow_permissions_for_session()
          : m.approval_dont_ask_again_for_session();
      intents.acceptForSession = 'approve';
    } else if (decision === 'decline') {
      responses.decline = { decision };
      labels.decline = m.approval_deny();
      intents.decline = 'deny';
    } else if (decision === 'cancel') {
      responses.cancel = { decision };
      labels.cancel = m.approval_decline_with_feedback();
      intents.cancel = 'cancel';
    } else if ('acceptWithExecpolicyAmendment' in decision) {
      const id = 'acceptWithExecpolicyAmendment';
      responses[id] = { decision };
      labels[id] = m.approval_allow_command_prefix();
      codes[id] = decision.acceptWithExecpolicyAmendment.execpolicy_amendment.join(' ');
      intents[id] = 'approve';
    } else if ('applyNetworkPolicyAmendment' in decision) {
      const amendment = decision.applyNetworkPolicyAmendment.network_policy_amendment;
      const id = `network:${amendment.action}:${amendment.host}`;
      responses[id] = { decision };
      labels[id] =
        amendment.action === 'allow'
          ? m.approval_allow_host_always({ host: amendment.host })
          : m.approval_block_host_always({ host: amendment.host });
      intents[id] = amendment.action === 'allow' ? 'approve' : 'deny';
    }
  });

  return {
    entry: { id: 0, kind: ApprovalKind.Exec, responses },
    pending: {
      id: params.approvalId ?? params.itemId,
      title: params.networkApprovalContext
        ? m.approval_network_request_title({ host: params.networkApprovalContext.host })
        : undefined,
      command: params.command ?? '',
      displayCommand: readDisplayCommand(params),
      kind: ApprovalKind.Exec,
      environment: params.environmentId
        ? { type: 'identified', environmentId: params.environmentId }
        : { type: 'unreported' },
      reason: params.reason,
      cwd: params.cwd,
      networkHost: params.networkApprovalContext?.host ?? null,
      commandActions: params.commandActions ?? [],
      permissionRules: permissionRules(params.additionalPermissions),
      options: approvalOptionsFromResponses(responses, labels, intents, codes),
    } satisfies PendingApproval,
  };
}

export function buildFileChangeApproval(params: AppServerFileChangeRequestApprovalParams) {
  const decisions: AppServerFileChangeApprovalDecision[] = [
    'accept',
    'acceptForSession',
    'decline',
    'cancel',
  ];
  const responses = Object.fromEntries(decisions.map((decision) => [decision, { decision }]));
  return {
    entry: { id: 0, kind: ApprovalKind.Patch, responses },
    pending: {
      id: params.itemId,
      turnId: params.turnId,
      title: m.approval_file_change_request(),
      command: m.approval_file_change_request(),
      kind: ApprovalKind.Patch,
      environment: { type: 'unreported' },
      reason: params.reason,
      grantRoot: params.grantRoot ?? null,
      options: approvalOptionsFromResponses(
        responses,
        {
          accept: m.approval_allow_file_changes(),
          acceptForSession: m.approval_allow_files_for_session(),
          decline: m.approval_deny(),
          cancel: m.approval_decline_with_feedback(),
        },
        { accept: 'approve', acceptForSession: 'approve', decline: 'deny', cancel: 'cancel' },
      ),
    } satisfies PendingApproval,
  };
}

export function buildPermissionsApproval(params: AppServerPermissionsRequestApprovalParams) {
  const granted = {
    ...(params.permissions.network ? { network: params.permissions.network } : {}),
    ...(params.permissions.fileSystem ? { fileSystem: params.permissions.fileSystem } : {}),
  };
  const response = (
    scope: AppServerPermissionGrantScope,
    strictAutoReview = false,
  ): AppServerPermissionsRequestApprovalResponse => ({
    permissions: granted,
    scope,
    ...(strictAutoReview ? { strictAutoReview } : {}),
  });
  const responses: Record<string, unknown> = {
    turn: response('turn'),
    strictTurn: response('turn', true),
    session: response('session'),
    decline: { permissions: {}, scope: 'turn' },
  };
  return {
    entry: { id: 0, kind: ApprovalKind.Permissions, responses },
    pending: {
      id: params.itemId,
      title: m.approval_additional_permissions_title(),
      command: m.approval_additional_permissions_title(),
      kind: ApprovalKind.Permissions,
      environment: params.environmentId
        ? { type: 'identified', environmentId: params.environmentId }
        : { type: 'unreported' },
      reason: params.reason,
      cwd: params.cwd,
      permissionRules: permissionRules(params.permissions),
      options: approvalOptionsFromResponses(
        responses,
        {
          turn: m.approval_allow_turn(),
          strictTurn: m.approval_allow_turn_strict(),
          session: m.approval_allow_session(),
          decline: m.approval_deny(),
        },
        { turn: 'approve', strictTurn: 'approve', session: 'approve', decline: 'deny' },
      ),
    } satisfies PendingApproval,
  };
}

function storePendingApproval(
  threadId: string,
  itemId: string,
  entry: PendingApprovalEntry,
  pendingApproval: PendingApproval,
) {
  if (
    pendingApprovals.get(pendingKey(threadId, itemId))?.id === entry.id &&
    hasPendingInteraction(threadId, 'approval', itemId)
  )
    return;
  pendingApprovals.set(pendingKey(threadId, itemId), entry);
  enqueuePendingInteraction(threadId, {
    type: 'approval',
    value: pendingApproval,
  });
}

function storePendingUserInput(
  threadId: string,
  turnId: string,
  itemId: string,
  params: Record<string, unknown>,
  requestId: JsonRpcId,
) {
  if (
    pendingUserInputs.get(pendingKey(threadId, itemId)) === requestId &&
    hasPendingInteraction(threadId, 'userInput', itemId)
  )
    return;
  pendingUserInputs.set(pendingKey(threadId, itemId), requestId);
  const questions = Array.isArray(params.questions) ? params.questions : [];
  recordPendingUserInput(threadId, turnId, {
    id: itemId,
    questions: questions.map((question, index) => {
      const q = question as Record<string, unknown>;
      return {
        id: protocolString(q.id, 'questions[].id', `question-${index + 1}`),
        header: protocolString(q.header, 'questions[].header', 'Input required'),
        question: protocolString(q.question, 'questions[].question', ''),
        isOther: q.isOther === true,
        isSecret: q.isSecret === true,
        options: Array.isArray(q.options)
          ? q.options.map((option) => {
              const o = option as Record<string, unknown>;
              return {
                label: protocolString(o.label, 'questions[].options[].label', ''),
                description: protocolString(o.description, 'questions[].options[].description', ''),
              };
            })
          : undefined,
      };
    }),
  });
}

function storePendingElicitation(
  threadId: string,
  requestKey: string,
  requestId: JsonRpcId,
  pendingElicitation: PendingElicitation,
) {
  if (
    pendingElicitations.get(pendingKey(threadId, requestKey)) === requestId &&
    hasPendingInteraction(threadId, 'elicitation', requestKey)
  )
    return;
  pendingElicitations.set(pendingKey(threadId, requestKey), requestId);
  enqueuePendingInteraction(threadId, {
    type: 'elicitation',
    value: pendingElicitation,
  });
}

export function handleServerRequest(request: JsonRpcRequest, sendRaw: SendRaw) {
  flushConversationFrame();
  const method = request.method;
  const params = (request.params as Record<string, unknown>) ?? {};
  const threadId = params.threadId as string;
  const itemId = params.itemId as string;

  const reply = (result?: unknown, error?: unknown) => {
    sendRaw(JSON.stringify({ jsonrpc: '2.0', id: request.id, result, error }));
  };

  if (method === 'item/commandExecution/requestApproval') {
    if (!threadId || !itemId) return reply(undefined, { code: -32602, message: 'Missing id' });
    const approval = buildCommandApproval({
      ...params,
      itemId,
    } as unknown as AppServerCommandExecutionRequestApprovalParams);
    storePendingApproval(
      threadId,
      approval.pending.id,
      { ...approval.entry, id: request.id },
      approval.pending,
    );
  } else if (method === 'item/fileChange/requestApproval') {
    if (!threadId || !itemId) return reply(undefined, { code: -32602, message: 'Missing id' });
    const approval = buildFileChangeApproval({
      ...params,
      itemId,
    } as unknown as AppServerFileChangeRequestApprovalParams);
    storePendingApproval(
      threadId,
      approval.pending.id,
      { ...approval.entry, id: request.id },
      approval.pending,
    );
  } else if (method === 'item/permissions/requestApproval') {
    if (!threadId || !itemId) return reply(undefined, { code: -32602, message: 'Missing id' });
    const permissionParams = params as unknown as AppServerPermissionsRequestApprovalParams;
    const approval = buildPermissionsApproval(permissionParams);
    storePendingApproval(
      threadId,
      approval.pending.id,
      { ...approval.entry, id: request.id },
      approval.pending,
    );
  } else if (method === 'item/tool/requestUserInput') {
    if (!threadId || !itemId) return reply(undefined, { code: -32602, message: 'Missing id' });
    const { turnId } = params;
    if (typeof turnId !== 'string' || turnId.length === 0) {
      return reply(undefined, { code: -32602, message: 'Missing or invalid turnId' });
    }
    storePendingUserInput(threadId, turnId, itemId, params, request.id);
  } else if (method === 'mcpServer/elicitation/request') {
    if (!threadId) return reply(undefined, { code: -32602, message: 'Missing threadId' });
    const elicitationParams = params as unknown as AppServerMcpServerElicitationRequestParams;
    const requestKey = normalizeJsonRpcId(request.id);
    let elicitation;
    try {
      elicitation = toElicitationRequest(elicitationParams);
    } catch (error) {
      return reply(undefined, {
        code: -32602,
        message: error instanceof Error ? error.message : String(error),
      });
    }
    storePendingElicitation(threadId, requestKey, request.id, {
      ...elicitation,
      requestId: requestKey,
    });
  } else if (method === CALL_APP_UI_TOOL) {
    const toolParams = params as unknown as AppServerClientToolCallParams;
    handleAppUiToolCall(toolParams)
      .then((result: AppServerClientToolCallResponse) => reply(result))
      .catch((error: unknown) => {
        reply({
          success: false,
          contentItems: [
            {
              type: 'inputText',
              text: error instanceof Error ? error.message : String(error),
            },
          ],
        });
      });
  } else if (method === 'account/chatgptAuthTokens/refresh') {
    resolveChatgptAuthTokensRefresh(params)
      .then((r) => reply(r))
      .catch((e) => reply(undefined, { code: -32000, message: String(e) }));
  } else {
    reply(undefined, { code: -32601, message: 'Method not supported by UI' });
  }
}

function resolveChatgptAuthTokensRefresh(
  params: Record<string, unknown>,
): Promise<{ accessToken: string; chatgptAccountId: string; chatgptPlanType?: string | null }> {
  const host = (
    window as Window & {
      codexBridge?: {
        refreshChatgptAuthTokens?: (p: { reason?: string; previousAccountId?: string }) => Promise<{
          accessToken: string;
          chatgptAccountId: string;
          chatgptPlanType?: string | null;
        }>;
      };
    }
  ).codexBridge;
  if (host?.refreshChatgptAuthTokens) {
    return host.refreshChatgptAuthTokens({
      reason: (params.reason as string) ?? undefined,
      previousAccountId: (params.previousAccountId as string) ?? undefined,
    });
  }
  return Promise.reject(new Error('Host bridge missing refreshChatgptAuthTokens'));
}
