# 手绘画板

`@ririv/sketch-ui` 是独立于聊天的 Svelte workspace 包。它负责画布渲染、画笔、文字、形状、选择、撤销和 PNG 导出；不包含弹窗、草稿存储、附件预览或消息发送。

## 使用

从包入口导入 `SketchBoard` 和 `SketchBoardProps`，在有明确宽高的容器里挂载。宿主传入：

- `initial`：打开时的 `SketchSheet`。换文档时按文档标识重新挂载画板；编辑期间由画板管理历史。
- `labels`：宿主语言对应的控件和工具文案。
- `safeArea`：四边的 CSS 长度；没有安全区的宿主可传 `0px`。
- `onChange`、`onExport`、`onClose`：接收新文档快照、PNG data URL 和关闭请求。

宿主可用画板实例的 `dismissActiveTool()` 优先退出文字编辑或形状面板；返回 `false` 表示没有需要收起的工具。宿主负责弹层、焦点归还和系统返回键。

画板沿用共享控件及主题。在 Tailwind 入口中将本包的 `src` 加入 `@source`，并载入共享控件所用的主题和交互样式。不要从包外导入内部渲染器或 Konva 节点；文档数据和包入口是可复用边界。
