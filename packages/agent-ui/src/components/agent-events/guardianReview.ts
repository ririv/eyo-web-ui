import type { GuardianReviewItem } from '../../model/index.js';
import * as m from '../../paraglide/messages.js';

export function guardianReviewActionText(action: GuardianReviewItem['action']) {
  switch (action.type) {
    case 'command':
      return m.guardian_review_action_run({ command: action.command });
    case 'execve':
      return m.guardian_review_action_run({
        command: [action.program, ...action.argv].filter(Boolean).join(' '),
      });
    case 'applyPatch':
      return action.files.length === 1
        ? m.guardian_review_action_edit_file({ file: action.files[0] })
        : m.guardian_review_action_edit_files({ count: action.files.length });
    case 'networkAccess':
      return m.guardian_review_action_network({ target: action.target });
    case 'mcpToolCall':
      return m.guardian_review_action_mcp({ tool: `${action.server}.${action.toolName}` });
    case 'requestPermissions':
      return action.reason?.trim()
        ? m.guardian_review_action_permissions_reason({ reason: action.reason })
        : m.guardian_review_action_permissions();
  }
}

export function guardianReviewStatusText(data: GuardianReviewItem) {
  if (data.status === 'inProgress') return m.guardian_review_status_in_progress();
  if (data.status === 'approved') return m.guardian_review_status_approved();
  if (data.status === 'timedOut') return m.guardian_review_status_timed_out();
  if (data.status === 'aborted') return m.guardian_review_status_aborted();
  return m.guardian_review_status_denied();
}
