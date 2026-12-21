// 用路径表示原来的圆角矩形和折线，让按钮复用同一个 SVG 节点。
export const COPY_ICON_PATH = 'M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2Z M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2';
export const CHECK_ICON_PATH = 'M20 6 9 17 4 12';
export const SVG_COPY = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${COPY_ICON_PATH}" pathLength="1"/></svg>`;
