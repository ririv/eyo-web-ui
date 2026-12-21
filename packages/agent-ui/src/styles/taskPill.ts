/* --- 任务胶囊轨道 --- */

/**
 * 胶囊玻璃底：使用轨道所在区域的底色，压在图片等高对比内容上也保持可读。
 * 只给胶囊本身加底，轨道空白处保持透明；状态色用 background-image 叠在玻璃底上，避免半透明状态色盖掉底色。
 */
const TASK_PILL_SURFACE_CLASS = 'bg-[var(--task-pill-background)] backdrop-blur-md';
const TASK_PILL_INSET_SHADOW =
  'shadow-[inset_0_1px_1px_rgba(15,23,42,0.06)] dark:shadow-[inset_0_1px_1px_rgba(0,0,0,0.30)]';

/** 胶囊本体：触控友好的固定高度，横向轨道内不被压缩。 */
export const TASK_PILL_BASE_CLASS = `flex h-8 shrink-0 items-center rounded-full px-2.5 text-[12px] font-medium transition-colors duration-[var(--motion-fast)] ${TASK_PILL_SURFACE_CLASS}`;

export const TASK_PILL_IDLE_CLASS =
  'hover:bg-[image:linear-gradient(var(--color-surface-hover),var(--color-surface-hover))]';

/** 展开态统一为软填充加轻内阴影，不使用边框。 */
export const TASK_PILL_ACTIVE_CLASS = `bg-[image:linear-gradient(var(--color-surface-selected),var(--color-surface-selected))] ${TASK_PILL_INSET_SHADOW}`;

export const TASK_PILL_BADGE_CLASS = 'bg-surface-active text-text-secondary';

export const TASK_PILL_DECORATED_IDLE_CLASS =
  'text-[color:var(--task-pill-ink)] bg-[image:var(--task-pill-fill)] hover:bg-[image:var(--task-pill-active-fill)]';
export const TASK_PILL_DECORATED_ACTIVE_CLASS =
  `text-[color:var(--task-pill-ink)] bg-[image:var(--task-pill-active-fill)] ${TASK_PILL_INSET_SHADOW}`;
export const TASK_PILL_DECORATED_BADGE_CLASS = 'bg-[var(--task-pill-badge)] text-inherit';

/** 胶囊内文案的最大宽度，避免长任务名撑破轨道。 */
export const TASK_PILL_LABEL_CLASS = 'min-w-0 max-w-[40vw] truncate sm:max-w-[14rem]';
