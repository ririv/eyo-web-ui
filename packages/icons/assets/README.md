# 图标资产

独立 SVG 文件放在此目录，并作为构建资源直接加载。文件名采用 `<name>-<size>.svg`，颜色使用 `currentColor`。

图标 URL 由包入口显式导出，界面通过 `SvgIcon` 使用 CSS mask 渲染，因此可以继承当前文字颜色，而不需要复制 SVG 路径。

## 审批操作图标

`interaction/` 下的 SVG 是 Web 审批按钮和 Android 悬浮助手共用的图形源。Web 直接使用 SVG，Android 使用由它生成的 VectorDrawable；两端各自提供颜色与图标尺寸。修改路径后，从 Web 仓库运行：

```sh
node packages/icons/scripts/sync-android-interaction-icons.mjs ../android-app
node packages/icons/scripts/sync-android-interaction-icons.mjs ../android-app --check
```

生成的资源随 Android 仓库提交，使原生模块可以独立构建，不需要在运行时加载 Web 资源。

## 副屏类型图标

`viewportPaneIconUrls` 用地球、手机和显示器分别表示浏览器、Android 和 Wayland 副屏。Web Mock 和 Android 小窗标题栏使用同源图形，不把类型图标当成应用图标。地球复用 `interaction/globe.svg`，另外两项由 `viewport/` 提供。

```sh
node packages/icons/scripts/sync-android-viewport-icons.mjs ../android-app
node packages/icons/scripts/sync-android-viewport-icons.mjs ../android-app --check
```

## 来源

- `terminal-14.svg` 来自 DeepSeek Harness 的 `IconApiOutline14`，按其 MIT 许可证使用。源文件：<https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/client/ui-primitives/src/icons/index.tsx>
- `subagent-robot-24.svg` 来自 MingCute Icons 的 Core Filled `robot.svg`，按 Apache-2.0 许可证使用。源文件：<https://cdn.jsdelivr.net/npm/@mingcute/svg@3.0.2/core-filled/robot.svg>；许可证：<https://github.com/mingcute-design/mingcute-icons/blob/main/LICENSE>
