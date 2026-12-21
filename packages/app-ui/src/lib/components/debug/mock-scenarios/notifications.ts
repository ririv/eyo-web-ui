import { CheckCircle2, CircleAlert, Info } from '@lucide/svelte';
import { MockAction } from '$lib/bridge/mock';
import * as m from '$lib/paraglide/messages.js';
import { sharedMessageStore, type MessageType } from '$lib/stores/sharedMessageStore.svelte';
import type { MockEntry, MockScenarioActions, MockSection } from './types';

const appearance = {
  INFO: { icon: Info, iconClass: 'text-accent' },
  SUCCESS: { icon: CheckCircle2, iconClass: 'text-green-500' },
  WARNING: { icon: CircleAlert, iconClass: 'text-amber-500' },
  ERROR: { icon: CircleAlert, iconClass: 'text-red-500' },
} satisfies Record<MessageType, Pick<MockEntry, 'icon' | 'iconClass'>>;

type Preview = { type: MessageType; message: () => string };
const error = (message: Preview['message']): Preview => ({ type: 'ERROR', message });
const success = (message: Preview['message']): Preview => ({ type: 'SUCCESS', message });

function group(id: string, label: string, previews: Preview[]) {
  return {
    id: `notifications:${id}`,
    label,
    collapsedByDefault: true,
    entries: previews.map(({ type, message }): MockEntry => {
      const text = message();
      return {
        ...appearance[type],
        label: text,
        title: text,
        // 只复用真实通知文案和显示入口，不执行产生通知的业务操作。
        run: () => sharedMessageStore.add(text, type),
      };
    }),
  };
}

export function notificationScenarios(
  { act }: Pick<MockScenarioActions, 'act'>,
): MockSection {
  const name = m.mock_notification_example_environment();
  const detail = m.mock_notification_example_detail();
  return {
    id: 'notifications',
    tab: 'notifications',
    title: m.mock_notifications_section(),
    entries: [
      { label: 'Info', ...appearance.INFO, run: act(MockAction.NotifyInfo) },
      { label: 'Success', ...appearance.SUCCESS, run: act(MockAction.NotifySuccess) },
      { label: 'Warning', ...appearance.WARNING, run: act(MockAction.NotifyWarning) },
      { label: 'Error', ...appearance.ERROR, run: act(MockAction.NotifyError) },
      group('chat', m.mock_notifications_chat(), [
        error(m.chat_queue_remove_failed),
        error(m.chat_queue_steer_failed),
        error(m.chat_queue_reorder_failed),
        error(m.input_draft_save_failed),
        error(m.input_native_editor_failed),
        error(m.input_permission_save_failed),
        success(m.chat_task_background_clean_success),
        error(m.chat_task_background_clean_failed),
        error(m.chat_task_background_stop_failed),
      ]),
      group('sessions-workspaces', m.mock_notifications_sessions_workspaces(), [
        success(m.session_link_copied),
        error(m.session_link_copy_failed),
        error(m.session_link_open_failed),
        error(m.session_action_failed),
        error(m.session_delete_failed),
        error(m.archived_sessions_restore_failed),
        error(m.chat_restore_reading_failed),
        error(m.project_unavailable),
        error(m.workspace_sessions_load_failed),
        error(m.workspace_environment_unavailable),
        error(() => m.execution_environment_restore_failed({ name, detail })),
        error(() => m.execution_environment_directory_unavailable({ path: '/workspace/demo', detail })),
        error(() => m.execution_environment_manual_reconnect_required({ name })),
        error(() => m.execution_environment_connect_cancelled({ name })),
      ]),
      group('models-account', m.mock_notifications_models_account(), [
        error(m.welcome_model_load_failed),
        error(m.settings_models_remove_default_connection),
        error(m.settings_models_remove_connection_environment_failed),
        error(m.settings_models_remove_connection_failed),
        error(m.settings_codex_account_authorize_failed),
        error(m.settings_codex_account_cancel_failed),
        error(m.settings_codex_account_logout_failed),
        error(m.settings_save_failed),
      ]),
      group('plugins', m.mock_notifications_plugins(), [
        error(m.app_plugins_unavailable),
        error(m.plugins_toggle_app_plugin_failed),
        error(m.plugins_configure_app_plugin_failed),
        error(m.plugins_toggle_skill_failed),
        error(m.plugins_save_mcp_server_failed),
        error(m.plugins_remove_mcp_server_failed),
        error(m.plugins_toggle_mcp_server_failed),
      ]),
      group('device', m.mock_notifications_device(), [
        error(m.system_permission_failed),
        error(m.phone_control_approval_reply_failed),
        error(m.ssh_execution_approval_reply_failed),
        error(m.termux_setup_failed),
        error(m.floating_assistant_failed),
        error(m.agent_viewport_panel_failed),
        error(m.agent_viewport_return_failed),
        error(m.agent_viewport_browser_command_failed),
      ]),
      group('server', m.mock_notifications_server(), [
        { type: 'WARNING', message: m.notification_config_warning_fallback },
        { type: 'INFO', message: () => m.notification_deprecation({ message: m.mock_notification_example_deprecation() }) },
        error(m.notification_unknown_server_error),
        success(m.notification_windows_sandbox_ready),
      ]),
    ],
  };
}
