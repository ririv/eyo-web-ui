import { VIEWPORT_BREAKPOINTS, viewportMediaQuery } from '@ririv/shared-kit';

export const SPLIT_LAYOUT_MIN_WIDTH = VIEWPORT_BREAKPOINTS.md;

export const SPLIT_LAYOUT_MEDIA_QUERY = viewportMediaQuery('md');

/**
 * 右侧面板并排显示的下限（对应 Tailwind 的 lg）。
 * 低于它时面板是整屏覆盖，转场也应该按「推进一层」来表达。
 */
export const DOCK_PANEL_SPLIT_MIN_WIDTH = VIEWPORT_BREAKPOINTS.lg;

export const DOCK_PANEL_SPLIT_MEDIA_QUERY = viewportMediaQuery('lg');

export type LayoutMode = 'stacked' | 'split';

export function layoutModeForWidth(viewportWidth: number): LayoutMode {
  return viewportWidth >= SPLIT_LAYOUT_MIN_WIDTH ? 'split' : 'stacked';
}
