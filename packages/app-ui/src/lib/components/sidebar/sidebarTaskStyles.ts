import { APP_INTERACTIVE_TRANSITION_CLASS } from '$lib/styles/appControls';

export const ICON_SIZE = 18;
export const SIDEBAR_TASK_FOREGROUND_CLASS = 'text-text-tertiary';
// 工具栏、分组和会话共用同一侧边距与末端槽位，图标大小不参与对齐。
export const SIDEBAR_CONTENT_INSET_CLASS = 'px-2';
export const SIDEBAR_ACTION_SLOT_INLINE_CLASS = 'flex w-8 shrink-0 items-center justify-center';
export const SIDEBAR_ACTION_SLOT_CLASS = `${SIDEBAR_ACTION_SLOT_INLINE_CLASS} h-8`;
// 行首图标统一居中在 32px 方槽里，文字再隔 ml-1，避免不同尺寸的图标让文字起点错位。
export const SIDEBAR_LEADING_SLOT_CLASS = SIDEBAR_ACTION_SLOT_CLASS;
export const SIDEBAR_LEADING_TEXT_GAP_CLASS = 'ml-1';
// 项目与分区标题比会话行重一级，用字重区分层级，不改字号和缩进。
export const SIDEBAR_GROUP_TITLE_CLASS = 'font-medium text-text-secondary';
export const SIDEBAR_SMALL_ICON_BUTTON_CLASS = `${SIDEBAR_ACTION_SLOT_CLASS} touch-target rounded-control text-text-muted transition-colors duration-[var(--motion-fast)] hover:text-text-primary`;
export const SIDEBAR_MENU_ITEM_CLASS = `flex w-full items-center gap-2 px-3 py-1.5 text-sm text-text-secondary rounded-menu-item ${APP_INTERACTIVE_TRANSITION_CLASS} hover:bg-surface-hover`;
export const SIDEBAR_TREE_ITEM_GAP_CLASS = 'space-y-0.5';

/**
 * 收起时文字靠父级宽度收缩自然裁掉，这里只负责淡入淡出。
 *
 * 不要再用 max-width 和 margin 做展开动画：它们是布局属性，侧栏里每个有文字的行都会
 * 在动画期间逐帧参与重排，行数越多越贵，而横向收起本来就已经由 pane 宽度动画表达了。
 */
export const SIDEBAR_TEXT_REVEAL_CLASS =
  'overflow-hidden whitespace-nowrap transition-opacity duration-300 ease-in-out';
export const SIDEBAR_TEXT_REVEALED_CLASS = 'opacity-100';
export const SIDEBAR_TEXT_HIDDEN_CLASS = 'opacity-0';
