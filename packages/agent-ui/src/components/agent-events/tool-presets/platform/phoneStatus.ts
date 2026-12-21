import * as m from '../../../../paraglide/messages.js';
import { object, type Json, type PlatformToolField } from './fields.js';

const states = new Map<string, () => string>([
  ['ready', m.msg_platform_tool_ready],
  ['disabled', m.msg_platform_tool_disabled],
  ['authorizationRequired', m.msg_phone_authorization_required],
  ['unsupported', m.msg_phone_unsupported],
  ['unavailable', m.msg_phone_unavailable],
  ['permissionRequired', m.msg_phone_permission_required],
  ['connecting', m.msg_phone_connecting],
  ['connected', m.msg_phone_connected],
  ['disconnected', m.msg_phone_disconnected],
  ['waitingForWireless', m.msg_phone_waiting_for_wireless],
  ['pairingRequired', m.msg_phone_pairing_required],
  ['failed', m.msg_phone_failed],
  ['locked', m.msg_phone_locked],
  ['screenOff', m.msg_phone_screen_off],
  ['windowRequired', m.msg_phone_window_required],
  ['available', m.msg_phone_available],
  ['open', m.msg_phone_open],
]);

function stateLabel(value: Json | undefined) {
  return typeof value === 'string' ? states.get(value)?.() : undefined;
}

function sourceLabel(value: Json | undefined) {
  switch (value) {
    case 'adb': return 'ADB';
    case 'shizuku': return 'Shizuku';
    case 'sui': return 'Sui';
    case 'accessibility': return m.msg_platform_tool_accessibility();
    default: return null;
  }
}

export const channelField: PlatformToolField = {
  label: m.msg_platform_tool_channel,
  value: (args) => args?.source === 'disabled' ? m.msg_platform_tool_channel_disabled() : sourceLabel(args?.source),
};

function capability(key: 'primaryScreen' | 'secondaryDisplay' | 'androidShell', label: () => string): PlatformToolField {
  return {
    label,
    value: (_, result) => {
      const row = object(result?.[key]);
      const state = stateLabel(row?.status);
      if (!row || !state) return null;
      const parts = [sourceLabel(row.source), state];
      const tree = stateLabel(row.uiTree);
      if (tree && (row.status === 'ready' || row.status === 'open')) {
        parts.push(m.msg_phone_tree({ status: tree }));
      }
      return parts.filter(Boolean).join(' · ');
    },
  };
}

export const phoneStatusFields: PlatformToolField[] = [
  {
    label: m.msg_phone_authorized,
    value: (_, result) => typeof result?.authorized === 'boolean'
      ? result.authorized ? m.msg_phone_granted() : m.msg_phone_authorization_required()
      : null,
  },
  capability('primaryScreen', m.msg_platform_tool_primary_ready),
  capability('secondaryDisplay', m.msg_platform_tool_secondary_ready),
  capability('androidShell', m.msg_phone_shell),
  {
    label: m.msg_platform_tool_accessibility,
    value: (_, result) => stateLabel(object(result?.accessibility)?.type) ?? null,
  },
];
