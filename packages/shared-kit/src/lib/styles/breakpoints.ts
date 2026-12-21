/** CSS 响应式样式与脚本布局判断共用的视口断点，单位统一为 CSS 像素。 */
export const VIEWPORT_BREAKPOINTS = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  '2xl': 1536,
} as const;

export function viewportMediaQuery(breakpoint: keyof typeof VIEWPORT_BREAKPOINTS): string {
  return `(min-width: ${VIEWPORT_BREAKPOINTS[breakpoint]}px)`;
}
