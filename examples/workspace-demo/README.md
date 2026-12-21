# 工作区示例插件包

在「插件 → 插件包」点添加，选中本目录并审查安装。这个标准包同时声明 Skills、MCP 和 App 扩展。

- Skills：在 Skills 页查看「工作区速览」和「工作区准备建议」。
- MCP：`workspace-demo` 提供 `get_demo_workspace`，`workspace-tips` 提供 `get_demo_setup_tips`。两者只返回固定数据，不读取用户文件、不联网。真实运行需要宿主的 PATH 上有 `node`。
- App 扩展：在「App 扩展」打开这个包，再手动选用示例背景。背景沿用仓库已有的 Mock 图片。

Mock 会预置同一个包用于检查界面，不启动真实 MCP 进程。
