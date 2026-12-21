# 主题

应用的外观由一份 CSS Token 表决定。主题只是“给其中一部分 Token 赋值”，用户可以同时启用多个主题，按顺序叠加成最终外观。没有父主题、子主题或单独的代码主题选择；代码配色、聊天排版、Markdown 和事件配色都是同一张表里的 Token。

```text
Token 默认值
  ↓ 叠加
启用的主题（设置页从下往上，靠上的优先）
  ↓ 叠加
强调色偏好
  ↓
写入页面的 CSS 变量
```

## 明暗模式

明暗模式与主题无关，可选「跟随系统」「浅色」「深色」。每个主题分别为 light 和 dark 提供值，也可以只提供其中一种：

- 只提供 light 的主题在深色模式下不生效，设置页标注「仅浅色模式」；只提供 dark 时同理。
- 同一模式下，主题也可以只写一部分 Token，没写的 Token 保留下层的值。

## 主题列表

设置页「外观」列出所有已注册的主题：

- 开关决定是否启用，拖动或「置顶」决定顺序。启用的主题按列表顺序叠加，靠上的覆盖靠下的。
- 应用本身不内置任何主题，默认外观就是 Token 默认值。主题都由插件提供。
- 插件停用后，它的主题从列表中隐藏，但启用状态和位置会保留；插件重新启用后主题回到原位并自动生效。

## 强调色

强调色是叠在所有主题之上的偏好层，选择「主题默认」时不覆盖。其他选项会覆盖强调色、悬停色、弱强调表面和主按钮前景色。

## Token 分类

Token 按名字区分用途。颜色 Token 统一以 `--color-` 开头，因为 Tailwind 会为 `--color-*` 生成 `text-*`、`bg-*` 等工具类；其他类型以所属区域开头。

| 区域             | 颜色 Token                 | 其他 Token                                  | 内容                                     |
| ---------------- | -------------------------- | ------------------------------------------- | ---------------------------------------- |
| 应用             | `--color-surface-*` 等     | `--shadow-app-*`、`--*-backdrop-filter`     | 背景、表面、文字、边框、强调色、阴影     |
| 代码             | `--color-code-*`           | `--code-block-*`                            | 代码块、行内代码背景与语法高亮           |
| 聊天排版         | `--color-chat-*`           | `--chat-body-*`、`--chat-agent-*` 等        | 正文、Agent 事件、代码与辅助文字的排版   |
| Markdown         | `--color-chat-markdown-*`  | `--chat-markdown-*`                         | 标题、列表、引用、链接、行内代码、表格   |
| 聊天事件         | `--color-chat-event-*`     | `--chat-event-*`                            | 事件标题、详情表面、图标颜色             |

插件 API 的 `inspectTokens()` 可列出当前所有 Token、说明和值类型。

## 主题插件

主题通过普通应用插件提供，不需要单独的“主题插件”机制。插件在 `apply(ctx)` 里调用 `ctx.theme.registerTheme()`：

```ts
ctx.theme.registerTheme(ctx, {
  id: 'example.nord',
  name: { en: 'Nord', zh: '北欧' },
  tokens: {
    light: {
      '--color-accent': '#5e81ac',
      '--color-code-keyword': '#5e81ac',
      '--color-chat-markdown-link': '#5e81ac',
    },
    dark: {
      '--color-accent': '#88c0d0',
      '--color-code-keyword': '#81a1c1',
    },
  },
  autoEnable: true,
});
```

- 第一个参数是插件自己的 Context，插件停止时注册的主题随之撤销。
- 主题只能写入已注册的 Token；写入未知 Token、重复 ID、light 和 dark 都没提供时会直接报错。
- `autoEnable: true` 让主题第一次注册时自动加到列表顶部并启用。是否加过会被记录下来，用户之后关掉它不会再被自动打开。
- 只想换代码配色或 Markdown 样式时，注册一个只写对应 Token 的小主题即可，用户可以把它叠在其他主题上面。

## 新增 Token

插件为自己的界面新增可主题化的样式时，先注册 Token，再让组件消费它；之后其他主题就可以给它赋值：

```ts
ctx.theme.registerToken(ctx, {
  variable: '--color-my-plugin-panel-background',
  description: '插件面板背景色。',
  valueType: 'color',
  defaults: { light: '#ffffff', dark: '#18181b' },
});
```

```css
.my-plugin-panel {
  background: var(--color-my-plugin-panel-background);
}
```

注册只声明默认值，不会自动生成 CSS 规则。Token 名称重复会报错；插件停止时 Token 随之撤销，仍引用它的主题保留原样，但该值不再输出。

## 组件级 Token

标题栏、消息输入框、侧栏和任务展开面板的材质都是普通 Token，主题直接赋值即可，没有专门的“毛玻璃”接口。例如一起调整窄屏侧栏和任务展开面板的底色：

```ts
tokens: {
  light: { '--color-floating-panel-background': 'var(--color-surface-muted)' },
  dark: { '--color-floating-panel-background': 'var(--color-surface-muted)' },
}
```

窄屏侧栏、任务展开面板和输入栏共用 `--composer-backdrop-filter`，但输入栏有自己的底色。大屏侧栏是分栏，用通用毛玻璃的底色和滤镜。标题栏窄屏控件默认由输入栏底色推导，但使用独立滤镜。

背景图片、Canvas 和视频不是 Token，使用 `shell.background` 或 `mainContent.background` 插槽。
