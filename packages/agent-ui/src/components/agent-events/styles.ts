export const AGENT_EVENT_ICON_SIZE = 14;
export const AGENT_EVENT_ICON_CSS_SIZE = `${AGENT_EVENT_ICON_SIZE}px`;
export const AGENT_EVENT_TRAILING_SLOT_WIDTH = 24;
// 轨道跟随图标色相，但只取 50% 浓度，作为装饰线退居幕后，不与图标争夺视线。
export const AGENT_EVENT_LINE_CLASS =
  'bg-[color-mix(in_srgb,var(--color-chat-event-current-icon)_50%,transparent)]';
// 标题继承事件行的主题行高，否则 14px × 1.5 会绕过聊天排版设置。
export const AGENT_EVENT_TITLE_TEXT_CLASS = `text-[14px] font-normal text-[color:var(--color-chat-event-title)]`;
export const AGENT_EVENT_DETAIL_TEXT_CLASS = `break-all whitespace-pre-wrap text-[14px] leading-normal text-[color:var(--color-chat-event-detail)]`;

export const AGENT_EVENT_CODE_TEXT_CLASS = `text-[13px] leading-5 font-mono text-[color:var(--color-chat-event-detail)]`;
export const TERMINAL_ROW_BLOCK_PADDING_CLASS = 'py-2';

/** 终端行与差异标题栏的复制按钮共用尺寸。 */
export const AGENT_EVENT_CODE_COPY_CLASS =
  '[--copy-button-width:20px] [--copy-button-height:20px] [--copy-button-padding:4px] [--copy-button-radius:6px] [--copy-button-icon-size:12px]';

/** 读取的是过程里的参考图，写入的是需要直接查看的产物。 */
export const AGENT_EVENT_IMAGE_PREVIEW_SIZE = {
  read: {
    frame: 'max-w-[min(100%,11rem)]',
    image: 'max-h-32 max-w-full',
  },
  write: 'max-h-[420px] max-w-full',
} as const;

/** 工具参数、工作目录和终端输出共用的详情表面。 */
export const AGENT_EVENT_DETAIL_SURFACE_CLASS =
  'rounded-xl bg-[var(--color-chat-event-detail-surface)] ring-1 ring-[var(--color-chat-event-detail-surface-border)] [backdrop-filter:var(--chat-event-detail-surface-backdrop-filter)] [-webkit-backdrop-filter:var(--chat-event-detail-surface-backdrop-filter)]';

/** 详情卡片内分段之间左右内缩的细线，与卡片内容的水平内边距对齐。 */
export const AGENT_EVENT_DETAIL_DIVIDER_CLASS =
  'relative before:pointer-events-none before:absolute before:inset-x-3 before:top-0 before:h-px before:bg-[var(--color-chat-event-detail-divider)]';

export const AGENT_EVENT_META_TEXT_CLASS = 'text-[color:var(--color-chat-event-meta)]';
export const AGENT_EVENT_CURRENT_ICON_TEXT_CLASS =
  'text-[color:var(--color-chat-event-current-icon)]';

export const AGENT_EVENT_ICON_CLASS = Object.freeze({
  exec: 'text-[color:var(--color-chat-event-exec)]',
  file: 'text-[color:var(--color-chat-event-file)]',
  web: 'text-[color:var(--color-chat-event-web)]',
  mcp: 'text-[color:var(--color-chat-event-mcp)]',
  collab: 'text-[color:var(--color-chat-event-collab)]',
  hook: 'text-[color:var(--color-chat-event-hook)]',
  plan: 'text-[color:var(--color-chat-event-plan)]',
  reasoning: 'text-[color:var(--color-chat-event-reasoning)]',
  question: 'text-[color:var(--color-chat-event-question)]',
  image: 'text-[color:var(--color-chat-event-image)]',
  wait: 'text-[color:var(--color-chat-event-wait)]',
});

export const AGENT_EVENT_SCOPE_CLASS = Object.freeze({
  exec: '[--color-chat-event-current-icon:var(--color-chat-event-exec)]',
  file: '[--color-chat-event-current-icon:var(--color-chat-event-file)]',
  web: '[--color-chat-event-current-icon:var(--color-chat-event-web)]',
  mcp: '[--color-chat-event-current-icon:var(--color-chat-event-mcp)]',
  clientTool: '[--color-chat-event-current-icon:var(--color-chat-event-client-tool)]',
  collab: '[--color-chat-event-current-icon:var(--color-chat-event-collab)]',
  hook: '[--color-chat-event-current-icon:var(--color-chat-event-hook)]',
  plan: '[--color-chat-event-current-icon:var(--color-chat-event-plan)]',
  reasoning: '[--color-chat-event-current-icon:var(--color-chat-event-reasoning)]',
  question: '[--color-chat-event-current-icon:var(--color-chat-event-question)]',
  image: '[--color-chat-event-current-icon:var(--color-chat-event-image)]',
  wait: '[--color-chat-event-current-icon:var(--color-chat-event-wait)]',
});

export const CLIENT_TOOL_GROUP_SCOPE_CLASS = Object.freeze({
  browser: '[--color-chat-event-current-icon:var(--color-chat-event-client-browser)]',
  device: '[--color-chat-event-current-icon:var(--color-chat-event-client-device)]',
  display: '[--color-chat-event-current-icon:var(--color-chat-event-client-display)]',
  development: '[--color-chat-event-current-icon:var(--color-chat-event-client-development)]',
});

export const AGENT_EVENT_DETAIL_MONO_TEXT_CLASS = `break-all whitespace-pre-wrap ${AGENT_EVENT_CODE_TEXT_CLASS}`;
