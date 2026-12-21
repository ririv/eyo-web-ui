import { ApprovalKind, type PendingApproval } from '@ririv/agent-ui';
import type { SessionStatePayload } from '$lib/types';
import * as m from '$lib/paraglide/messages.js';

/** 审批关联同一会话、同一轮次和同一个文件修改条目，不从授权目录推断目标。 */
export function fileChangeApprovalItem(
  session: SessionStatePayload | null,
  approval: PendingApproval,
) {
  if (approval.kind !== ApprovalKind.Patch) return;
  const item = session?.turns
    .find((turn) => turn.id === approval.turnId)
    ?.items.find((item) => item.id === approval.id && item.type === 'fileChange');
  return item?.type === 'fileChange' ? item : undefined;
}

export function fileChangeApprovalLines(
  session: SessionStatePayload | null,
  approval: PendingApproval,
): string[] {
  const item = fileChangeApprovalItem(session, approval);
  if (!item) return [];
  return item.changes.map(({ path, kind }) => {
    switch (kind.type) {
      case 'add':
        return m.approval_patch_add({ path });
      case 'delete':
        return m.approval_patch_delete({ path });
      case 'update':
        return kind.move_path
          ? m.approval_patch_move({ source: path, target: kind.move_path })
          : m.approval_patch_update({ path });
    }
  });
}

export function isFileChangeFeedback(approval: PendingApproval, actionId?: string): boolean {
  return approval.kind === ApprovalKind.Patch && actionId === 'cancel';
}
