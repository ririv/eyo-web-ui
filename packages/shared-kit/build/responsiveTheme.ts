import { normalizePath, type Plugin } from 'vite';
import { VIEWPORT_BREAKPOINTS } from '../src/lib/styles/breakpoints.ts';

export function responsiveThemeCss(): string {
  return `@theme {\n  --breakpoint-*: initial;\n${Object.entries(VIEWPORT_BREAKPOINTS)
    .map(([name, width]) => `  --breakpoint-${name}: ${width}px;`)
    .join('\n')}\n}`;
}

/** 在 Tailwind 编译前为宿主样式注入同一份断点，开发与生产构建均生效。 */
export function responsiveTheme(stylesheet: string): Plugin {
  const entry = normalizePath(stylesheet);
  return {
    name: 'ririv-responsive-theme',
    enforce: 'pre',
    transform: {
      // 由构建器过滤入口，避免为每个 JS/Svelte 模块调用一次样式转换钩子。
      filter: { id: new RegExp(`^${entry.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\?.*)?$`) },
      handler(source) {
        // 不能让 JS 用 px、CSS 用默认 rem 各自判断桌面形态：宿主字体设置、缩放和
        // 临界宽度会暴露两套判断的分歧。所有响应式变体都由同一份像素断点生成。
        return { code: `${source}\n${responsiveThemeCss()}\n`, map: null };
      },
    },
  };
}
