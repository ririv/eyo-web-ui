import { configDefaults, defineConfig } from 'vitest/config';
import { defaultServerConditions } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath, URL } from 'node:url';

/*
 * 仓库里多数测试是纯逻辑的，跑在默认的 node 环境。需要 DOM 的测试在文件顶部
 * 用 `// @vitest-environment jsdom` 单独声明，避免为了少数几个文件让全部测试
 * 都背上 jsdom 的启动开销。
 */
export default defineConfig({
  define: { __EYO_BUILD_FEATURES__: '[]' },
  plugins: [svelte()],
  resolve: {
    // 组件测试要拿到编译后的浏览器版 Svelte 运行时；工作区 @ririv 包解析到源码。
    conditions: ['@ririv/source', 'browser'],
    alias: {
      // 与 packages/app-ui/vite.config.ts 保持一致；目前只有 app-ui 使用 $lib。
      $lib: fileURLToPath(new URL('./packages/app-ui/src/lib', import.meta.url)),
    },
  },
  ssr: {
    resolve: {
      conditions: ['@ririv/source', ...defaultServerConditions],
    },
  },
  test: {
    setupFiles: ['./vitest.setup.ts'],
    // 打包产物会带上测试文件的副本，只跑源码中的测试。
    exclude: [...configDefaults.exclude, '**/dist/**', '**/.svelte-kit/**'],
    // 默认会把 CSS 置空；主题和聊天间距测试需要读取对应样式源文件。
    css: {
      include: [
        /agent-ui\/src\/styles\/(?:theme-defaults|chat-typography)\.css/,
        /app-ui\/src\/(?:app|lib\/theme\/app-theme-defaults)\.css/,
      ],
    },
    server: {
      deps: {
        // 这些依赖直接发布 .svelte 源文件，必须走 vite 编译而不是当外部模块加载。
        inline: [/@lucide\/svelte/, /^@ririv\//],
      },
    },
  },
});
