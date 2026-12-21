import type { CommandAction } from '../model/index.js';
import * as m from '../paraglide/messages.js';

/** Build the stable tool-name/detail pair used by command agent event rows. */
export function commandActionAgentEventTitle(
  actions: CommandAction[] | undefined,
  command: string,
): { name: string; detail: string } {
  if (!actions?.length) return { name: m.command_action_run(), detail: command };

  const actionTypes = new Set(actions.map((action) => action.type));
  if (actionTypes.size === 1) {
    return {
      name: commandActionLabel(actions[0]),
      detail: actions.map(commandActionDetail).join(' · '),
    };
  }

  return {
    name: m.command_action_run(),
    detail: actions
      .map((action) => `${commandActionLabel(action)} ${commandActionDetail(action)}`)
      .join(' · '),
  };
}

export function commandActionDetail(action: CommandAction): string {
  switch (action.type) {
    case 'read':
      return action.name;
    case 'listFiles':
      return action.path ?? action.command;
    case 'search':
      if (action.query && action.path) {
        return m.command_action_search_detail({ query: action.query, path: action.path });
      }
      return action.query ?? action.command;
    case 'unknown':
      return action.command;
  }
}

export function commandActionLabel(action: CommandAction): string {
  switch (action.type) {
    case 'read':
      return m.command_action_read();
    case 'listFiles':
      return m.command_action_list();
    case 'search':
      return m.command_action_search();
    case 'unknown':
      return m.command_action_run();
  }
}
