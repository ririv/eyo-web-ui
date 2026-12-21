/**
 * Shared frosted-glass filter. The owner may replace
 * `--glass-surface-backdrop-filter` locally or set it to `none`.
 */
export const FROSTED_GLASS_EFFECT_CLASS =
  '[backdrop-filter:var(--glass-surface-backdrop-filter)] [-webkit-backdrop-filter:var(--glass-surface-backdrop-filter)]';

/** Shared frosted-glass background; independently composable with the filter. */
export const FROSTED_GLASS_BACKGROUND_CLASS = 'bg-[var(--glass-surface-background)]';

/** Default frosted-glass surface composed from background and filter. */
export const FROSTED_GLASS_SURFACE_CLASS = `${FROSTED_GLASS_BACKGROUND_CLASS} ${FROSTED_GLASS_EFFECT_CLASS}`;

/** 弹出层的边框和阴影，可与任意背景材质组合。 */
export const POPOVER_FRAME_CLASS = 'border border-border-popover shadow-app-popover';

export const POPOVER_GLASS_SURFACE_CLASS = `${POPOVER_FRAME_CLASS} bg-surface-glass ${FROSTED_GLASS_EFFECT_CLASS}`;
