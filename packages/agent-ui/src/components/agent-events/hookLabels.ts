import type { HookRunItem, HookRunEntry } from '../../model/index.js';
import * as m from '../../paraglide/messages.js';

// 按协议联合类型穷尽映射；新增事件时必须补齐文案，不直接展示技术字段。
const eventLabels = {
  preToolUse: m.chat_hook_pre_tool_use,
  permissionRequest: m.chat_hook_permission_request,
  postToolUse: m.chat_hook_post_tool_use,
  preModelRequest: m.chat_hook_pre_model_request,
  postModelRequest: m.chat_hook_post_model_request,
  preCompact: m.chat_hook_pre_compact,
  postCompact: m.chat_hook_post_compact,
  sessionStart: m.chat_hook_session_start,
  sessionEnd: m.chat_hook_session_end,
  userPromptSubmit: m.chat_hook_user_prompt_submit,
  subagentStart: m.chat_hook_subagent_start,
  subagentStop: m.chat_hook_subagent_stop,
  stop: m.chat_hook_stop,
  interrupt: m.chat_hook_interrupt,
} satisfies Record<HookRunItem['eventName'], () => string>;

const statusLabels = {
  running: m.chat_hook_status_running,
  completed: m.chat_hook_status_completed,
  failed: m.chat_hook_status_failed,
  blocked: m.chat_hook_status_blocked,
  stopped: m.chat_hook_status_stopped,
} satisfies Record<HookRunItem['status'], () => string>;

const entryLabels = {
  warning: m.chat_hook_entry_warning,
  stop: m.chat_hook_entry_stop,
  feedback: m.chat_hook_entry_feedback,
  context: m.chat_hook_entry_context,
  error: m.chat_hook_entry_error,
} satisfies Record<HookRunEntry['kind'], () => string>;

export function hookEventLabel(event: HookRunItem['eventName']) {
  return eventLabels[event]();
}

export function hookStatusLabel(status: HookRunItem['status']) {
  return statusLabels[status]();
}

export function hookEntryLabel(kind: HookRunEntry['kind']) {
  return entryLabels[kind]();
}
