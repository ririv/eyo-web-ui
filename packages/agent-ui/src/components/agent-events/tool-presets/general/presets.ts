import { Wrench } from '@lucide/svelte';
import type { ClientToolCall } from '../../../../model/index.js';
import * as m from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import PluginIcon from '../../PluginIcon.svelte';

export function generalToolPreset(data: ClientToolCall) {
  const { presentation, namespace, tool } = data;
  const name = namespace ? `${namespace}.${tool}` : tool;
  switch (presentation.type) {
    case 'plugin': {
      const detail = presentation.name?.[getLocale() === 'zh' ? 'zh' : 'en'];
      return { icon: PluginIcon, title: m.msg_app_plugin_run(), detail, tooltip: detail };
    }
    case 'conversationQuestion':
      return { icon: Wrench, title: m.msg_conversation_question() };
    case 'command':
      return { icon: Wrench, title: name, detail: presentation.description };
    case 'generic':
      return { icon: Wrench, title: name };
  }
}
