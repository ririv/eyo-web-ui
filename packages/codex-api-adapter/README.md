# Codex API 适配器

## 模块职责

`@ririv/codex-api-adapter` 位于界面与 `@ririv/codex-api` 之间，把 app-server 的传输对象转换为界面可长期依赖的领域模型。

当前适配范围包括：

- 将协议 `Model` 映射为只包含界面所需字段的 `ModelDescriptor`。
- 将协议配置读取结果映射为 `ModelConfiguration`。
- 将界面的模型配置意图映射为 Codex 配置路径。
- 隔离默认服务等级等协议常量。
- 将输入区内容映射为 `turn/start` 和 `turn/steer` 参数。
- 将上下文用量映射为界面统计模型。
- 将账号、登录和限额响应映射为设置页模型。
- 将 MCP elicitation 请求与响应映射为界面交互模型。

## 依赖方向

```text
已适配界面
  -> @ririv/codex-api-adapter
      -> @ririv/codex-api
          -> Codex app-server
```

Bridge 负责注入具体 RPC 客户端和组合界面状态副作用。组件只消费适配器类型与 Bridge 暴露的领域操作，不直接读取生成协议类型。

## 类型边界

界面使用 `ModelConfigurationEdit` 表达配置意图。它是一个和类型，只允许以下合法操作：

- 选择提供商。
- 选择模型。
- 设置推理强度。
- 设置服务等级。

`model_provider`、`model_reasoning_effort` 等配置路径只存在于适配器内部。界面不拼接路径，也不传递通用配置修改对象。

API 连接的定义由 Rust 宿主保存，模型选择不会再次写入连接定义。

输入区使用 `ComposerInput`。文本输入不携带 `text_elements`，该协议字段只在提交到 app-server 时由适配器补齐。计划模式同样由适配器转换成 Codex 协作模式，界面不构造协议对象。

## 扩展约束

- 新增界面需要的字段时，先判断它是否属于稳定的界面语义，再加入领域模型。
- 不为完整协议对象创建一比一别名；只暴露当前界面需要的信息。
- 不在适配器中访问 Svelte store、DOM、国际化或平台 API。
- 不把 Bridge 的会话状态副作用下沉到适配器。
- 新增适配映射时必须覆盖协议输入与界面输出测试。
