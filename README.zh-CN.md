[English](README.md) · **简体中文**

# Eyo Web UI

这是 [Eyo](https://github.com/ririv/Eyo) 的共享 Svelte 界面。Eyo 基于开源 Codex 项目独立开发。本工作区包含聊天、工具执行记录、Markdown、LaTeX 公式、图表、文件预览和主题系统。

## 在浏览器中体验

使用 Node.js 24 或更新版本和 npm，在仓库根目录运行：

```sh
npm ci
npm run dev:app
```

打开[本地 Mock](http://localhost:5173/?mock#/chat)。示例会话和模拟回复不需要 API 密钥或原生宿主。实际会话需要兼容的 Eyo 宿主。

## 构建与检查

```sh
npm run build -w @ririv/app-ui
npm run check -w @ririv/app-ui
npm test
```

生产产物输出到 `packages/app-ui/dist/`。要生成可部署到静态服务器的 Mock，运行 `npm run build -w @ririv/app-ui -- --mode mock`。

## 目录入口

- `packages/app-ui`：应用外壳、聊天、设置和插件界面。
- `packages/agent-ui`：会话渲染、工具事件和富文本消息。
- `packages/shared-kit-svelte`：可复用的 Svelte 组件。
- `packages/theme-runtime`：主题解析和样式 Token 叠加，见[主题说明](docs/themes.md)。

## 许可证

源码采用 [Apache License 2.0](LICENSE)，另见 [NOTICE](NOTICE) 和[第三方署名](THIRD_PARTY.md)。生产构建会为实际打包的依赖生成 `THIRD_PARTY_NOTICES.txt`。
