import type { ApprovalPermissionRule } from '../model/index.js';
import * as m from '../paraglide/messages.js';

const permissionKinds = ['network', 'read', 'write', 'deny'] as const;
export type ApprovalPermissionKind = (typeof permissionKinds)[number];

export interface ApprovalPermissionGroup {
  kind: ApprovalPermissionKind;
  name: string;
  label: string;
  entries: string[];
}

export function describeApprovalPermissions(rules: readonly ApprovalPermissionRule[]) {
  const groups: Record<ApprovalPermissionKind, string[]> = {
    network: [],
    read: [],
    write: [],
    deny: [],
  };
  for (const rule of rules) {
    if (rule.type === 'network') {
      groups.network.push(
        rule.enabled ? m.approval_permission_network_allow() : m.approval_permission_network_deny(),
      );
    } else {
      groups[rule.access].push(rule.target);
    }
  }
  const names = {
    network: m.approval_permission_network(),
    read: m.approval_permission_read(),
    write: m.approval_permission_write(),
    deny: m.approval_permission_deny(),
  };
  return permissionKinds.flatMap((kind): ApprovalPermissionGroup[] => {
    const entries = groups[kind];
    const name = names[kind];
    return entries.length === 0
      ? []
      : [
          {
            kind,
            name,
            label: m.approval_permission_count({ name, count: entries.length }),
            entries,
          },
        ];
  });
}
