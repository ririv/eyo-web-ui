import type { ThemeDefinition, ThemeTokenValues } from '@ririv/app-plugin-runtime';

function schemeColor(light: string, dark: string) {
  return Object.freeze({ light, dark });
}

const CATEGORY_COLORS = Object.freeze({
  '--color-chat-event-exec': schemeColor('#2563eb', '#60a5fa'),
  '--color-chat-event-file': schemeColor('#92400e', '#d6a15d'),
  '--color-chat-event-web': schemeColor('#0284c7', '#38bdf8'),
  '--color-chat-event-mcp': schemeColor('#0891b2', '#22d3ee'),
  '--color-chat-event-client-tool': schemeColor('#c2410c', '#fb923c'),
  '--color-chat-event-client-browser': schemeColor('#4338ca', '#a5b4fc'),
  '--color-chat-event-client-device': schemeColor('#047857', '#6ee7b7'),
  '--color-chat-event-client-display': schemeColor('#7e22ce', '#c084fc'),
  '--color-chat-event-client-development': schemeColor('#be185d', '#f9a8d4'),
  '--color-chat-event-collab': schemeColor('#0ea5e9', '#7dd3fc'),
  '--color-chat-event-hook': schemeColor('#65a30d', '#a3e635'),
  '--color-chat-event-plan': schemeColor('#047857', '#34d399'),
  '--color-chat-event-reasoning': schemeColor('#4d7c0f', '#bef264'),
  '--color-chat-event-question': schemeColor('#ca8a04', '#facc15'),
  '--color-chat-event-image': schemeColor('#0f766e', '#5eead4'),
  '--color-chat-event-wait': schemeColor('#64748b', '#94a3b8'),
});

function byScheme(scheme: 'light' | 'dark'): ThemeTokenValues {
  return Object.freeze(
    Object.fromEntries(Object.entries(CATEGORY_COLORS).map(([name, colors]) => [name, colors[scheme]])),
  );
}

/** 彩色事件主题只提供类别颜色；展开线直接复用同一颜色。 */
export const COLORFUL_EVENTS_THEME: ThemeDefinition = Object.freeze({
  id: 'infinity.colorful-events',
  name: Object.freeze({ en: 'Colorful events', zh: '彩色事件' }),
  tokens: Object.freeze({ light: byScheme('light'), dark: byScheme('dark') }),
  autoEnable: true,
});
