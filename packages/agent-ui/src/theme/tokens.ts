/**
 * agent-ui 公开的主题 CSS 变量注册表。
 *
 * 组件只读取这些变量；宿主可以用任意主题运行时覆盖它们，`styles.css` 中的
 * 默认值由同一份注册表校验，保证脱离宿主时也能正常渲染。
 */

export type AgentUiThemeTokenValueType = 'color' | 'shadow' | 'css';

export type AgentUiThemeToken = Readonly<{
  variable: `--${string}`;
  description: string;
  valueType: AgentUiThemeTokenValueType;
  defaults: Readonly<{ light: string; dark: string }>;
}>;

function token(
  variable: `--${string}`,
  description: string,
  valueType: AgentUiThemeTokenValueType,
  light: string,
  dark: string = light,
): AgentUiThemeToken {
  return Object.freeze({
    variable,
    description,
    valueType,
    defaults: Object.freeze({ light, dark }),
  });
}

/** Markdown Styling 子域公开的组件级 CSS 变量。 */
export const MARKDOWN_STYLING_TOKENS: readonly AgentUiThemeToken[] = Object.freeze([
  token('--color-chat-markdown-body', 'Markdown 正文颜色。', 'color', 'var(--color-text-primary)'),
  token('--chat-markdown-flow-gap', 'Markdown 普通内容块间距。', 'css', '0.75em'),
  token(
    '--chat-markdown-contained-gap',
    'Markdown 代码块、表格等容器块间距。',
    'css',
    'var(--chat-markdown-flow-gap)',
  ),
  token(
    '--color-chat-markdown-heading',
    'Markdown 标题颜色。',
    'color',
    'var(--color-text-primary)',
  ),
  token('--chat-markdown-heading-font-weight', 'Markdown 标题字重。', 'css', '700'),
  token('--chat-markdown-heading-line-height', 'Markdown 标题行高。', 'css', '1.25'),
  token('--chat-markdown-h1-font-size', 'Markdown 一级标题字号。', 'css', '2.25em'),
  token('--chat-markdown-h2-font-size', 'Markdown 二级标题字号。', 'css', '1.5em'),
  token('--chat-markdown-h3-font-size', 'Markdown 三级标题字号。', 'css', '1.25em'),
  token('--chat-markdown-h4-font-size', 'Markdown 四级标题字号。', 'css', '1em'),
  token('--chat-markdown-h5-font-size', 'Markdown 五级标题字号。', 'css', '0.875em'),
  token('--chat-markdown-h6-font-size', 'Markdown 六级标题字号。', 'css', '0.85em'),
  token(
    '--chat-markdown-heading-large-margin-block',
    'Markdown 一至三级标题外边距。',
    'css',
    '1.25em 0.625em',
  ),
  token(
    '--chat-markdown-heading-small-margin-block',
    'Markdown 四至六级标题外边距。',
    'css',
    '1em 0.5em',
  ),
  token(
    '--color-chat-markdown-strong',
    'Markdown 强调文字颜色。',
    'color',
    'var(--color-text-primary)',
  ),
  token('--chat-markdown-strong-font-weight', 'Markdown 强调文字字重。', 'css', '600'),
  token('--chat-markdown-list-padding-inline-start', 'Markdown 列表起始缩进。', 'css', '1.45em'),
  token('--chat-markdown-list-item-gap', 'Markdown 列表项间距。', 'css', '0.375em'),
  token(
    '--color-chat-markdown-list-marker',
    'Markdown 列表标记颜色。',
    'color',
    'var(--color-text-secondary)',
  ),
  token(
    '--color-chat-markdown-blockquote',
    'Markdown 引用文字颜色。',
    'color',
    'var(--color-text-secondary)',
  ),
  token(
    '--color-chat-markdown-blockquote-border',
    'Markdown 引用边线颜色。',
    'color',
    'var(--color-border-strong)',
  ),
  token('--chat-markdown-blockquote-border-width', 'Markdown 引用边线宽度。', 'css', '0.25rem'),
  token(
    '--chat-markdown-blockquote-padding-inline-start',
    'Markdown 引用起始内边距。',
    'css',
    '0.85em',
  ),
  token('--chat-markdown-blockquote-font-style', 'Markdown 引用字体样式。', 'css', 'normal'),
  token('--chat-markdown-blockquote-font-weight', 'Markdown 引用字重。', 'css', '400'),
  token('--color-chat-markdown-link', 'Markdown 链接颜色。', 'color', '#2563eb', '#60a5fa'),
  token(
    '--color-chat-markdown-link-hover',
    'Markdown 链接悬浮颜色。',
    'color',
    '#1d4ed8',
    '#93c5fd',
  ),
  token('--chat-markdown-link-font-weight', 'Markdown 链接字重。', 'css', '500'),
  token('--chat-markdown-link-decoration', 'Markdown 链接装饰线。', 'css', 'none'),
  token('--chat-markdown-link-hover-decoration', 'Markdown 链接悬浮装饰线。', 'css', 'none'),
  token(
    '--color-chat-markdown-inline-code',
    'Markdown 行内代码文字颜色。',
    'color',
    'var(--color-code-foreground)',
  ),
  token('--chat-markdown-inline-code-opacity', 'Markdown 行内代码背景色的混合比例。', 'css', '70%'),
  token(
    '--color-chat-markdown-inline-code-background',
    'Markdown 行内代码实际绘制的背景。',
    'color',
    'color-mix(in srgb, var(--color-code-background) var(--chat-markdown-inline-code-opacity), transparent)',
  ),
  token(
    '--chat-markdown-inline-code-backdrop-filter',
    'Markdown 行内代码的背景滤镜。',
    'css',
    'none',
  ),
  token('--chat-markdown-inline-code-font-size', 'Markdown 行内代码字号。', 'css', '0.92em'),
  token('--chat-markdown-inline-code-font-weight', 'Markdown 行内代码字重。', 'css', '400'),
  token('--chat-markdown-inline-code-radius', 'Markdown 行内代码圆角。', 'css', '0.25rem'),
  token(
    '--chat-markdown-inline-code-padding',
    'Markdown 行内代码内边距。',
    'css',
    '0.125em 0.25em',
  ),
  token('--chat-markdown-table-font-size', 'Markdown 表格字号。', 'css', '0.875rem'),
  token(
    '--color-chat-markdown-table-border',
    'Markdown 表格边线颜色。',
    'color',
    'var(--color-border-subtle)',
  ),
  token(
    '--color-chat-markdown-table-header-background',
    'Markdown 表头背景色。',
    'color',
    'var(--color-surface-translucent)',
  ),
  token('--chat-markdown-table-header-font-weight', 'Markdown 表头字重。', 'css', '600'),
  token(
    '--chat-markdown-table-cell-padding',
    'Markdown 表格单元格内边距。',
    'css',
    '0.5rem 0.75rem',
  ),
  token(
    '--color-chat-markdown-rule',
    'Markdown 分隔线颜色。',
    'color',
    'var(--color-border-subtle)',
  ),
]);

/** Chat Typography 及其子域公开的 CSS 变量。 */
export const CHAT_TYPOGRAPHY_TOKENS: readonly AgentUiThemeToken[] = Object.freeze([
  token('--chat-body-font-size', '聊天正文字号。', 'css', '1rem'),
  token('--chat-body-line-height', '聊天正文行高。', 'css', '26px'),
  token(
    '--color-chat-agent-turn-mask',
    'Agent 轮次内容遮罩；设为 transparent 可关闭。',
    'color',
    'color-mix(in srgb, var(--color-surface-base) 35%, transparent)',
  ),
  token(
    '--chat-flow-gap',
    '聊天内容块间距；默认引用正文字号。',
    'css',
    'var(--chat-body-font-size)',
  ),
  token('--chat-agent-event-font-size', 'Agent 事件字号。', 'css', '0.75rem'),
  token('--chat-agent-event-line-height', 'Agent 事件行高。', 'css', '22px'),
  token('--chat-code-font-size', '聊天代码字号。', 'css', '0.875rem'),
  token('--chat-code-line-height', '聊天代码行高。', 'css', '1.5'),
  token('--chat-caption-font-size', '聊天辅助说明字号。', 'css', '10px'),
  ...MARKDOWN_STYLING_TOKENS,
]);

const defaultEventIconColor = 'var(--color-chat-event-title)';
const defaultClientToolIconColor = 'var(--color-chat-event-client-tool)';

/** Chat Event Theme 公开的 CSS 变量；默认值保持中性视觉。 */
export const CHAT_EVENT_THEME_TOKENS: readonly AgentUiThemeToken[] = Object.freeze([
  token('--color-chat-event-title', '事件标题颜色。', 'color', '#4b5563', '#c8ced8'),
  token('--color-chat-retry', '重连提示的柔和红色。', 'color', '#bf4048', '#f2757b'),
  token('--color-chat-event-detail', '事件详情颜色。', 'color', '#4b5563', '#d1d5db'),
  token(
    '--color-chat-event-detail-surface-base',
    '事件详情表面的基础颜色。',
    'color',
    '#f1f4f7',
    '#232323',
  ),
  token('--chat-event-detail-surface-opacity', '事件详情表面的背景色混合比例。', 'css', '65%'),
  token(
    '--color-chat-event-detail-surface',
    '事件详情表面实际绘制的背景。',
    'color',
    'color-mix(in srgb, var(--color-chat-event-detail-surface-base) var(--chat-event-detail-surface-opacity), transparent)',
    'color-mix(in srgb, var(--color-chat-event-detail-surface-base) var(--chat-event-detail-surface-opacity), transparent)',
  ),
  token('--chat-event-detail-surface-backdrop-filter', '事件详情表面的背景滤镜。', 'css', 'none'),
  token(
    '--color-chat-event-detail-surface-border',
    '事件详情表面的边框颜色；默认无边框，仅依靠背景色阶区分。',
    'color',
    'transparent',
    'transparent',
  ),
  token(
    '--color-chat-event-detail-divider',
    '事件详情卡片内分段之间的细线颜色。',
    'color',
    'rgb(15 23 42 / 0.06)',
    'rgb(255 255 255 / 0.06)',
  ),
  token('--color-chat-event-meta', '事件元信息颜色。', 'color', '#9ca3af', '#6b7280'),
  token('--color-chat-event-exec', '命令执行事件图标颜色。', 'color', defaultEventIconColor),
  token('--color-chat-event-file', '文件事件图标颜色。', 'color', defaultEventIconColor),
  token('--color-chat-event-web', '网络事件图标颜色。', 'color', defaultEventIconColor),
  token('--color-chat-event-mcp', 'MCP 事件图标颜色。', 'color', defaultEventIconColor),
  token('--color-chat-event-client-tool', '客户端工具事件图标颜色。', 'color', defaultEventIconColor),
  token('--color-chat-event-client-browser', '客户端浏览器工具图标颜色。', 'color', defaultClientToolIconColor),
  token('--color-chat-event-client-device', '客户端设备操控工具图标颜色。', 'color', defaultClientToolIconColor),
  token('--color-chat-event-client-display', '客户端副屏工具图标颜色。', 'color', defaultClientToolIconColor),
  token('--color-chat-event-client-development', '客户端开发工具图标颜色。', 'color', defaultClientToolIconColor),
  token('--color-chat-event-collab', '协作事件图标颜色。', 'color', defaultEventIconColor),
  token('--color-chat-event-hook', 'Hook 事件图标颜色。', 'color', defaultEventIconColor),
  token('--color-chat-event-plan', '计划事件图标颜色。', 'color', defaultEventIconColor),
  token('--color-chat-event-reasoning', '推理事件图标颜色。', 'color', defaultEventIconColor),
  token('--color-chat-event-question', '询问事件图标颜色。', 'color', defaultEventIconColor),
  token('--color-chat-event-image', '图像事件图标颜色。', 'color', defaultEventIconColor),
  token('--color-chat-event-wait', '等待事件图标颜色。', 'color', defaultEventIconColor),
]);

/** 代码高亮独立公开的主题 CSS 变量。 */
export const CODE_THEME_TOKENS: readonly AgentUiThemeToken[] = Object.freeze([
  token('--color-code-background', '代码块背景色。', 'color', '#f9fafb', '#1e1e1e'),
  token('--code-block-surface-opacity', '代码块表面的背景色混合比例。', 'css', '70%', '70%'),
  token(
    '--color-code-block-surface',
    '代码块表面实际绘制的背景。',
    'color',
    'color-mix(in srgb, var(--color-code-background) var(--code-block-surface-opacity), transparent)',
    'color-mix(in srgb, var(--color-code-background) var(--code-block-surface-opacity), transparent)',
  ),
  token(
    '--color-code-block-surface-border',
    '代码块表面的轻量轮廓颜色。',
    'color',
    'rgb(15 23 42 / 0.05)',
    'rgb(255 255 255 / 0.05)',
  ),
  token('--code-block-surface-backdrop-filter', '代码块表面的背景滤镜。', 'css', 'none', 'none'),
  token('--color-code-foreground', '代码默认文字颜色。', 'color', '#343a40', '#c9d1d9'),
  token('--color-code-comment', '代码注释颜色。', 'color', '#868e96', '#adb5bd'),
  token('--color-code-punctuation', '代码标点颜色。', 'color', '#495057', '#ced4da'),
  token('--color-code-keyword', '代码关键字颜色。', 'color', '#d6336c', '#faa2c1'),
  token('--color-code-string', '代码字符串颜色。', 'color', '#2f9e44', '#69db7c'),
  token('--color-code-title', '代码标题与函数颜色。', 'color', '#6741d9', '#b197fc'),
  token('--color-code-variable', '代码变量与运算符颜色。', 'color', '#e8590c', '#ffa94d'),
  token('--color-code-literal', '代码字面量颜色。', 'color', '#1c7ed6', '#4dabf7'),
  token('--color-code-builtin', '代码内置符号颜色。', 'color', '#1c7ed6', '#4dabf7'),
  token('--color-code-meta', '代码元信息颜色。', 'color', '#1971c2', '#74c0fc'),
  token('--color-code-meta-string', '代码元信息字符串颜色。', 'color', '#2b8a3e', '#8ce99a'),
  token('--color-code-selector', '代码选择器颜色。', 'color', '#d6336c', '#faa2c1'),
  token('--color-code-section', '代码章节颜色。', 'color', '#1971c2', '#74c0fc'),
  token('--color-code-bullet', '代码项目符号颜色。', 'color', '#e8590c', '#ffa94d'),
  token('--color-code-addition', '代码新增内容颜色。', 'color', '#2b8a3e', '#8ce99a'),
  token(
    '--color-code-addition-background',
    '代码新增内容背景色。',
    'color',
    '#ebfbee',
    'rgba(105, 219, 124, 0.1)',
  ),
  token('--color-code-deletion', '代码删除内容颜色。', 'color', '#c92a2a', '#ff8787'),
  token(
    '--color-code-deletion-background',
    '代码删除内容背景色。',
    'color',
    '#fff5f5',
    'rgba(255, 107, 107, 0.1)',
  ),
]);
