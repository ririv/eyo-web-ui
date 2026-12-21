import type { PrivilegeIdentity } from './phoneControl';

export const PHONE_CONTROL_APPROVAL_METHOD = 'i-platform/phoneControl/approval';

export type PhoneControlApprovalRequest = Readonly<{ threadId: string }> &
  (
    | Readonly<{ type: 'adb' }>
    | Readonly<{ type: 'shizuku'; product: 'shizuku' | 'sui'; identity: PrivilegeIdentity }>
  );

export type PhoneControlApprovalDecision = 'accept' | 'decline';
export type PendingPhoneControlApproval = Readonly<{
  requestId: string;
  request: PhoneControlApprovalRequest;
}>;
