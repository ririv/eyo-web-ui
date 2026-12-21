# @ririv/agent-ui

与后端无关的 Agent 会话组件库（Svelte 5 + Tailwind CSS v4）：消息列表、工具调用事件、计划与任务轨道、子代理、审批与交互卡片、Markdown（代码高亮、KaTeX、Mermaid）。

组件只接收显式的数据与回调，不持有运行时状态，也不引用任何后端协议类型。宿主负责把自己的协议数据转换成 `src/model` 中的渲染模型，并把用户操作回传给后端。

## 快速查看

```sh
npm run demo   # http://localhost:5180，基于 demo/fixtures.ts 的静态会话
```

演示页同时是一份最小宿主实现，接入时可直接参考 `demo/`。

## 接入

### 1. 样式

```css
/* 宿主的 Tailwind 入口 */
@import 'tailwindcss';
@import '@ririv/agent-ui/styles.css';
@source "<path-to>/node_modules/@ririv/agent-ui/dist";
@source "<path-to>/shared-kit-svelte/src";
@source "<path-to>/shared-kit/src";
@plugin "@tailwindcss/typography";

@variant dark (&:where(.dark, .dark *));
@variant can-hover (@media (hover: hover));
```

`styles.css` 包含 KaTeX 样式、主题变量默认值、聊天排版和代码高亮。组件中的工具类由宿主的 Tailwind 生成，因此必须把组件目录加入 `@source`（安装包时为 `dist`，monorepo 内为 `src`）。深色模式通过祖先元素上的 `.dark` 类切换。

### 2. 宿主基础变量

组件使用宿主设计系统的基础语义变量，agent-ui 不提供默认值。`demo/demo.css` 给出了一份完整的最小取值（浅色与深色），需要提供的变量如下：

| 类别     | 变量                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 颜色     | `--color-{bg-primary, bg-secondary, bg-tertiary, border-primary, surface-base, surface-muted, surface-raised, surface-glass, surface-translucent, surface-input, surface-hover, surface-active, surface-selected, user-message-background, composer-background, text-primary, text-secondary, text-muted, border-subtle, border-strong, border-popover, accent, accent-soft, primary-button-foreground, scrollbar-thumb, scrollbar-thumb-hover}`、`--accent` |
| 圆角     | `--radius-{control, list-row, card, menu, menu-item, popover, composer}`、`--menu-inset`                                                                                                                                                                                                                                                                                                                                                                              |
| 阴影     | `--shadow-app-{control, popover, sheet}`                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 玻璃材质 | `--glass-surface-background`、`--glass-surface-backdrop-filter`、`--composer-backdrop-filter`                                                                                                                                                                                                                                                                                                                                                                         |
| 动效     | `--motion-fast`、`--motion-normal`                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 布局     | `--app-header-height`、`--app-composer-safe-bottom`、`--app-task-track-height`、`--app-task-track-fade`、`--app-scrollbar-size`                                                                                                                                                                                                                                                                                                       |

颜色、圆角和阴影需要在 `@theme` 中注册，才能生成 `bg-surface-muted`、`rounded-popover` 等工具类。

聊天排版、事件配色与代码主题的变量由 agent-ui 自己声明（`CHAT_TYPOGRAPHY_TOKENS`、`CHAT_EVENT_THEME_TOKENS`、`CODE_THEME_TOKENS`），`styles.css` 以零优先级提供默认值，宿主的主题运行时可直接覆盖。

### 3. 宿主能力与语言

```ts
import { setAgentUiHost, setAgentUiLocale } from '@ririv/agent-ui';

setAgentUiHost({
  openExternalUrl: (url) => {
    /* 打开外部链接 */
  },
  localFileUrl: async (path) => ({ url: '/* 本地文件可访问地址 */' }),
  // 可选：读取交互式 HTML 预览内容；不提供时只展示代码。
  readInteractivePreview: async (path, signal) => '<html>…</html>',
  // 可选：在指定根节点上应用局部代码主题，返回清理函数。
  installCodeTheme: (themeId, root) => () => {},
});

setAgentUiLocale('zh'); // 'zh' | 'en'
```

`setAgentUiHost` 需在组件初始化阶段调用；在 `mount()` 场景下可改用 `agentUiHostContext(host)` 作为 `context` 传入。

会话视图的根组件还需调用 `provideConversationDisclosure()`，用于保存折叠与展开状态。

### 4. 文案

文案由 Paraglide 编译，产物（`src/paraglide`）不入库。在源码方式使用时，宿主构建需要一并编译：

```ts
// vite.config.ts
paraglideVitePlugin({
  project: '<path-to>/agent-ui/project.inlang',
  outdir: '<path-to>/agent-ui/src/paraglide',
  strategy: ['globalVariable', 'baseLocale'],
});
```

打包产物（`dist/`）已包含编译后的文案，无需此步骤。

## 打包

```sh
npm run package   # svelte-package -> dist/，包含 .d.ts 类型声明
```

## 源码与产物

`exports` 默认指向 `dist/`，同时提供自定义条件 `@ririv/source` 指向 `src/`。monorepo 内的宿主通过该条件直接使用源码，无需先打包：

- TypeScript：根 `tsconfig.json` 的 `customConditions: ["@ririv/source"]`
- Vite：`resolve.conditions` 与 `ssr.resolve.conditions` 前置 `@ririv/source`
- Vitest：同上，见根 `vitest.config.ts`

源码中的相对导入一律写明扩展名（`.js`、`.svelte`），打包后的产物可被 Node 原生 ESM 直接解析。

## 发布状态

独立发布前还需要：依赖的 `@ririv/shared-kit`、`@ririv/shared-kit-svelte`、`@ririv/icons` 先行发布，或内联到本包。
