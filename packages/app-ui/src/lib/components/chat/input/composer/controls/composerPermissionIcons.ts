import { Hand, Shield, ShieldAlert, ShieldQuestionMark } from '@lucide/svelte';
import type { ComposerPermissionState } from '../composerPermissions.svelte';

const permissionIcons = {
  requestApproval: Hand,
  fullAccess: ShieldAlert,
  custom: Shield,
  unreported: ShieldQuestionMark,
} satisfies Record<ComposerPermissionState['selection'], typeof Shield>;

export function composerPermissionIcon(selection: ComposerPermissionState['selection']) {
  return permissionIcons[selection];
}
