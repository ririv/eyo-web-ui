export const APP_INTERACTIVE_RADIUS_CLASS = 'rounded-list-row';

export const APP_INTERACTIVE_TRANSITION_CLASS = 'transition-colors duration-[var(--motion-fast)]';

export const APP_INTERACTIVE_SELECTED_CLASS = 'bg-surface-selected text-text-primary';

export const APP_INTERACTIVE_IDLE_CLASS =
  'text-text-secondary hover:bg-surface-hover';

export const APP_INTERACTIVE_MUTED_IDLE_CLASS =
  'text-text-muted hover:bg-surface-hover';

export const APP_PILL_TAB_CLASS = 'gap-1 rounded-full px-2.5 py-1 text-xs font-medium';

export const APP_ICON_BUTTON_INTERACTION_CLASS =
  `rounded-control ${APP_INTERACTIVE_TRANSITION_CLASS} hover:bg-surface-hover`;

export const APP_ICON_BUTTON_CLASS = `${APP_ICON_BUTTON_INTERACTION_CLASS} text-text-muted`;

export const APP_ICON_BUTTON_SELECTED_CLASS =
  'rounded-control bg-surface-selected text-text-primary transition-colors duration-[var(--motion-fast)]';

/**
 * 图标控件的视觉尺寸是 32px / 28px，手指按不准，但视觉不该为了好按而变大。
 * touch-target 让命中区与视觉尺寸脱钩：外观不变，粗指针设备下用伪元素在底下
 * 铺满 48px。详见 shared-kit 的 interaction.css。
 */
const ICON_CONTROL_BOX_CLASS = 'flex h-8 w-8 items-center justify-center touch-target';

export const APP_ICON_CONTROL_CLASS = `${ICON_CONTROL_BOX_CLASS} ${APP_ICON_BUTTON_CLASS}`;

/**
 * 同一行并排的紧凑控件共用 32px 高度：图标按钮取 IconButton 的 md 档（32px），
 * 文字控件（如面包屑）取同高的 height 类。两者必须同步修改。
 */
export const APP_COMPACT_CONTROL_SIZE = { iconButton: 'md', heightClass: 'h-8' } as const;

/** 分组标题的右侧操作不带底色，悬浮反馈只作用于前景。 */
export const APP_GROUP_HEADER_ACTION_CLASS =
  'inline-flex min-h-9 min-w-11 shrink-0 items-center justify-center rounded-control px-1 whitespace-nowrap text-text-secondary';

/** 分组图标按钮保留 40px 点击区，交互底色只画在居中的 32px 方块里。 */
export const APP_SETTINGS_GROUP_ICON_ACTION_CLASS = [
  'relative isolate inline-flex size-10 shrink-0 items-center justify-center rounded-control bg-transparent text-text-muted',
  'before:pointer-events-none before:absolute before:inset-1 before:-z-10 before:rounded-control',
  'before:transition-colors before:duration-[var(--motion-fast)] motion-reduce:before:transition-none',
  'enabled:hover:before:bg-surface-hover enabled:active:before:bg-surface-active',
].join(' ');

/** 移除操作平时保持中性，悬浮时显示危险色。 */
export const APP_ICON_DANGER_CONTROL_CLASS = `flex h-8 w-8 items-center justify-center touch-target rounded-control text-text-muted ${APP_INTERACTIVE_TRANSITION_CLASS} enabled:hover:bg-danger/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/40 disabled:pointer-events-none`;

/** 页面返回控件保持透明底色。 */
export const APP_PAGE_BACK_CONTROL_CLASS =
  'flex h-8 w-8 items-center justify-center touch-target rounded-control bg-transparent text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40';

/** 内容宽度页面的水平内边距；标题栏与正文共用，保证标题和正文左缘对齐。 */
export const APP_PAGE_CONTENT_INLINE_CLASS = 'px-4 md:px-5';
export const APP_PAGE_CONTENT_WIDTH_CLASS = {
  '2xl': 'max-w-2xl',
  '3xl': 'max-w-3xl',
} as const;
export type AppPageContentWidth = keyof typeof APP_PAGE_CONTENT_WIDTH_CLASS;

/** 聊天正文和随聊天列对齐的控件共用同一宽度档位。 */
export const APP_CHAT_COLUMN_WIDTH_CLASS = APP_PAGE_CONTENT_WIDTH_CLASS['3xl'];

/** 设置详情的表单分组统一留出 24px；禁用字段时仍保留分组间距。 */
export const APP_SETTINGS_FORM_STACK_CLASS = 'flex min-w-0 flex-col gap-6';

export const APP_ICON_CONTROL_SELECTED_CLASS = `${ICON_CONTROL_BOX_CLASS} ${APP_ICON_BUTTON_SELECTED_CLASS}`;

export const APP_SECONDARY_ICON_CONTROL_BOX_CLASS =
  'flex h-7 w-7 items-center justify-center touch-target';

export const APP_SECONDARY_ICON_CONTROL_CLASS = `${APP_SECONDARY_ICON_CONTROL_BOX_CLASS} ${APP_ICON_BUTTON_CLASS}`;

export const APP_ACTION_CONTROL_BOX_CLASS = 'py-1.5';

export const APP_ACTION_CONTROL_TEXT_CLASS = 'text-sm leading-5';

export const APP_ACTION_CONTROL_CLASS = `flex items-center gap-1.5 rounded-control px-2 ${APP_ACTION_CONTROL_BOX_CLASS} ${APP_ACTION_CONTROL_TEXT_CLASS} transition-colors duration-[var(--motion-fast)] hover:bg-surface-hover`;

export const APP_ACTION_CONTROL_MUTED_CLASS = `${APP_ACTION_CONTROL_CLASS} text-text-muted`;

export const APP_ACTION_CONTROL_ICON_SIZE = 18;

/** 列表下方的添加、恢复入口：图标与文字分别对齐列表行的 leading 和内容列。 */
export const APP_LIST_ACTION_CLASS = `inline-flex items-center gap-2.5 rounded-list-row bg-surface-hover px-3 py-2 text-sm font-medium text-text-secondary ${APP_INTERACTIVE_TRANSITION_CLASS} enabled:hover:bg-surface-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:pointer-events-none disabled:opacity-50`;

/* --- 输入区上方的下拉控件 --- */

/**
 * 输入区上方那一排下拉按钮（执行环境、工作目录）的统一外观。
 *
 * 它们并排显示、语义同级，任何一处单独调尺寸或悬浮态都会立刻显出高低差，
 * 所以样式集中在这里，组件只负责内容。
 */
export const APP_COMPOSER_CONTROL_CLASS = 'flex h-9 items-center gap-1.5 rounded-control px-2.5 text-[13px] font-medium text-text-secondary transition-colors select-none hover:bg-surface-hover md:h-auto md:min-h-[26px] md:py-1';

export const APP_COMPOSER_CONTROL_OPEN_CLASS =
  'bg-surface-selected text-text-primary';

export const APP_COMPOSER_ICON_CONTROL_CLASS =
  'flex size-10 shrink-0 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-surface-hover md:size-[26px]';

/** 下拉按钮的最大宽度，保证一行能并排放下多个控件。 */
export const APP_COMPOSER_CONTROL_WIDTH_CLASS = 'max-w-[9rem] md:max-w-[11rem]';

export const APP_HEADER_ROW_CLASS = 'h-12';

export const APP_HEADER_SAFE_AREA_CLASS = 'pt-[var(--app-safe-area-top)]';

export const APP_HEADER_WITH_SAFE_AREA_CLASS = `h-[var(--app-header-height)] ${APP_HEADER_SAFE_AREA_CLASS}`;

// 标题和中性图标共用静止色，悬浮、按压交给前景反馈。
export const APP_HEADER_NEUTRAL_FOREGROUND_CLASS = 'text-text-secondary';

export const APP_HEADER_NEUTRAL_ICON_BUTTON_CLASS =
  `${ICON_CONTROL_BOX_CLASS} rounded-control hover:bg-surface-hover ${APP_HEADER_NEUTRAL_FOREGROUND_CLASS} ${APP_INTERACTIVE_TRANSITION_CLASS}`;

// 新聊天和当前会话的顶栏共用安全区与对齐位置；窄屏空隙不拦截交互。
export const APP_CHAT_HEADER_FRAME_CLASS =
  `${APP_HEADER_WITH_SAFE_AREA_CLASS} z-40 flex shrink-0 items-center gap-1 px-3 max-md:gap-2 max-md:pointer-events-none max-md:pl-[max(1rem,env(safe-area-inset-left,0px))] max-md:pr-[max(1rem,env(safe-area-inset-right,0px))]`;

// 悬浮和展开叠在半透明底色上，不替换底色。
export const APP_CHAT_HEADER_CONTROL_HEIGHT_CLASS = 'max-md:h-10';

export const APP_CHAT_HEADER_CONTROL_CLASS =
  `max-md:chat-header-control-backdrop max-md:pointer-events-auto max-md:rounded-full ${APP_CHAT_HEADER_CONTROL_HEIGHT_CLASS}`;

export const APP_CHAT_HEADER_ICON_CONTROL_CLASS = `${APP_CHAT_HEADER_CONTROL_CLASS} max-md:w-10 max-md:shrink-0`;

/* --- 分组表面内的块级按钮 --- */

export const APP_BLOCK_BUTTON_BASE_CLASS = `flex w-full items-center justify-center gap-2 rounded-control px-3 text-sm font-medium ${APP_INTERACTIVE_TRANSITION_CLASS} disabled:opacity-50`;

/** 主行动：实心强调色。 */
export const APP_BLOCK_BUTTON_PRIMARY_CLASS = `${APP_BLOCK_BUTTON_BASE_CLASS} py-2.5 bg-accent text-primary-button-foreground hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`;

/** 表单提交：手机满宽便于触摸，桌面按内容收缩，不占满内容列。 */
export const APP_FORM_PRIMARY_ACTION_CLASS = `${APP_BLOCK_BUTTON_PRIMARY_CLASS} disabled:pointer-events-none md:w-auto md:min-w-24 md:px-4 md:py-2`;

/**
 * 次要行动：不描边，靠两级叠加色拉开层次。
 * surface-input 在深色下与 surface-muted 同色，放在分组表面上会完全消失，
 * 所以这里取 hover(轻) → active(实) 这组叠加值，深浅主题下都能看见。
 */
export const APP_BLOCK_BUTTON_SECONDARY_CLASS = `${APP_BLOCK_BUTTON_BASE_CLASS} py-2 bg-surface-hover text-text-secondary hover:bg-surface-active`;

export const APP_FORM_SECONDARY_ACTION_CLASS = `${APP_BLOCK_BUTTON_SECONDARY_CLASS} py-2.5 disabled:pointer-events-none md:w-auto md:min-w-24 md:px-4 md:py-2`;

/** 详情页标题操作按内容收缩，粗指针命中区由 touch-target 单独扩展。 */
export const APP_DETAIL_ACTION_CLASS = 'inline-flex min-h-8 max-w-full shrink-0 items-center justify-center gap-1.5 rounded-control px-2.5 py-1 text-center text-sm font-medium touch-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50 transition-colors duration-[var(--motion-fast)]';
export const APP_DETAIL_PRIMARY_ACTION_CLASS = `${APP_DETAIL_ACTION_CLASS} bg-accent text-primary-button-foreground enabled:hover:bg-accent-hover`;
export const APP_DETAIL_SECONDARY_ACTION_CLASS = `${APP_DETAIL_ACTION_CLASS} bg-surface-hover text-text-secondary enabled:hover:bg-surface-active`;

/** 危险操作使用浅红背景与红色文字，保持与同组按钮相同的尺寸。 */
export const APP_BLOCK_BUTTON_DANGER_CLASS = `${APP_BLOCK_BUTTON_BASE_CLASS} py-2 bg-danger/10 text-danger enabled:hover:bg-danger/20 focus-visible:outline-none enabled:focus-visible:ring-2 enabled:focus-visible:ring-danger/40 disabled:pointer-events-none`;

/** 设置行右侧的紧凑行动，与次要块级按钮同一组叠加色，只随文字收缩宽度。 */
export const APP_INLINE_BUTTON_CLASS = `inline-flex shrink-0 items-center gap-1.5 rounded-full bg-surface-hover px-3 py-1.5 text-[13px] font-medium text-text-secondary ${APP_INTERACTIVE_TRANSITION_CLASS} enabled:hover:bg-surface-active focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50`;

/** 分组表面上的只读信息块，与次要按钮同一层叠加色。 */
export const APP_BLOCK_PANEL_CLASS = 'rounded-control bg-surface-hover';
