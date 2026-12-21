/** 覆盖主内容的浮层共用底色和模糊；挂载位置与合成时机由各容器负责。 */
export const FLOATING_PANEL_MATERIAL = {
  background: 'var(--color-floating-panel-background)',
  backdropFilter: 'var(--composer-backdrop-filter)',
} as const;
