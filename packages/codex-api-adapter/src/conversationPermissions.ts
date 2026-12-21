import type { AppServerThreadStartResponse } from '@ririv/codex-api';

export type ConversationPermissionMode = 'requestApproval' | 'fullAccess';
export type EffectiveConversationPermission = ConversationPermissionMode | 'custom';

export const DEFAULT_NEW_CONVERSATION_PERMISSION = 'requestApproval' satisfies ConversationPermissionMode;

type PermissionSnapshot = Pick<
  AppServerThreadStartResponse,
  'approvalPolicy' | 'approvalsReviewer' | 'activePermissionProfile'
> & { sandbox: AppServerThreadStartResponse['sandbox'] };

export function toProtocolConversationPermission(mode: ConversationPermissionMode) {
  return mode === 'fullAccess'
    ? { permissions: ':danger-full-access', approvalPolicy: 'never', approvalsReviewer: 'user' } as const
    : { permissions: ':workspace', approvalPolicy: 'on-request', approvalsReviewer: 'user' } as const;
}

export function conversationPermissionFromHost({
  approvalPolicy,
  approvalsReviewer,
  activePermissionProfile,
  sandbox,
}: PermissionSnapshot): EffectiveConversationPermission {
  if (approvalPolicy === 'never' && sandbox.type === 'dangerFullAccess') return 'fullAccess';
  if (
    approvalPolicy === 'on-request' &&
    approvalsReviewer === 'user' &&
    sandbox.type === 'workspaceWrite' &&
    (activePermissionProfile === null || activePermissionProfile.id === ':workspace')
  ) return 'requestApproval';
  return 'custom';
}
