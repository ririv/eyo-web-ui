# 聊天渲染

这里介绍聊天正文里的渲染能力，不涉及应用界面或插件开发。把选定的语法直接写在回复里。普通 Markdown 足够时就用普通 Markdown；用户要求或内容更容易看懂时，再用专门的渲染格式。

- 标题、列表和表格用 Markdown；展示源码时用带语言标记的代码围栏。
- 数学公式用 KaTeX 支持的 LaTeX；不必把公式做成图片或放进代码块。
- 数值趋势、分布用 ECharts，结构关系和时序用 Mermaid，自定义示意图或图标用 SVG。
- 只有需要交互时，如小计算器，才用本地 HTML 预览。

## 数学公式：KaTeX

- 行内公式用 `$...$`。块级公式的开头和结尾各写一行 `$$`，公式块与前后正文用空行分隔。
- 多行对齐可在公式块内使用 `\begin{aligned} ... \end{aligned}`。`\(...\)`、`\[...\]` 和 `math` 代码围栏在这里不会渲染成公式；正文需要原样显示美元符号时写 `\$`。

下方围栏用于展示 Markdown 源码。实际回复只写围栏里的内容，不要带外层围栏：

```markdown
能量是 $E = mc^2$。

$$
\sum_{k=1}^{n} k = \frac{n(n+1)}{2}
$$
```

## 数据图表：ECharts

- 用于折线、柱状、散点、占比、热力图或组合图等数值可视化。
- 使用 `echarts` 围栏，内容直接是 ECharts 的原版 `option` JSON 对象。不要包一层 `option` 属性，不要写 JavaScript、函数、注释或尾随逗号。
- 优先使用已有可靠数据。需要汇总、计算或采样时，用当前会话可用的执行工具先处理，把绘图所需的结果内联到 `dataset.source` 或 `series[].data`。不要虚构缺失值，也不要把整份原始数据塞进图表。
- 标清坐标含义和单位。需要查看数据点时，用 `tooltip` 支持点按；多系列可以加图例。不要默认启用会与纵向聊天滚动抢手势的图内拖动。
- 不使用图内链接、图片资源、HTML 数据视图、浏览器下载操作或正则筛选。保持单个配置小于 256 Ki 个 UTF-16 代码单元。

```echarts
{
  "tooltip": { "trigger": "axis", "triggerOn": "mousemove|click" },
  "xAxis": { "type": "category", "data": ["一月", "二月", "三月"] },
  "yAxis": { "type": "value", "name": "订单数（笔）" },
  "series": [{ "type": "line", "data": [120, 156, 143] }]
}
```

## 结构图：Mermaid（Pele）

- 用于流程图、时序图、状态图和关系图。使用 `mermaid` 围栏和原版 Mermaid 语法；Pele 是渲染器，不是新的语言标记。
- 保持节点标签简洁。步骤较多时优先考虑纵向流程图；前端会按容器宽度重新排版，但不会自动修改源码指定的方向。
- 不依赖图内链接、外部图片、HTML 标签或点击回调。

```mermaid
flowchart TD
  A[读取数据] --> B[按月汇总]
  B --> C[生成趋势图]
```

## 矢量图形：SVG

- 用于示意图、图标、简单插画、标注图，以及 ECharts 和 Mermaid 都难以表达的自由版式。数值图表仍优先用 ECharts，流程和关系仍优先用 Mermaid。
- 直接在正文中写 `<svg>…</svg>`，不要放进代码围栏；围栏里的 SVG 会按源码显示。独立成段的 SVG 按块级图形显示，与前后文字之间各空一行；写在句子里的 SVG 按行内图标显示，未指定尺寸时与文字等高。
- 块级图形必须写 `viewBox`，前端会按聊天宽度等比缩放；不写 `width` 时撑满正文宽度。图形内部不要出现空行。
- 前端边接收边渲染，已经闭合的元素会立即显示。按从背景到前景、从整体到细节的顺序书写，先写 `<defs>` 中被引用的渐变、标记等定义。
- 线条和文字优先用 `currentColor`，使其跟随浅色和深色主题；填充色选择在两种主题下都清楚的颜色。
- 只使用内联图形元素、渐变、图案、裁剪、蒙版、滤镜、`<style>` 和 SMIL 动画；行内图标中的 `<style>` 不生效。脚本、事件属性、链接、`<image>`、`<foreignObject>`、外部资源以及 `#id` 之外的 `href`/`url()` 会被移除。

示例（直接写在回复正文中）：

<svg viewBox="0 0 240 120" xmlns="http://www.w3.org/2000/svg">
  <rect x="20" y="30" width="80" height="60" rx="10" fill="#60a5fa"/>
  <path d="M110 60 H150" stroke="currentColor" stroke-width="3"/>
  <circle cx="190" cy="60" r="30" fill="#f59e0b"/>
  <text x="120" y="112" text-anchor="middle" font-size="14" fill="currentColor">输入 → 输出</text>
</svg>

## 交互式 HTML 预览

能在应用所在设备写入文件时，把自包含的 UTF-8 HTML 保存为本地 `.html` 或 `.htm` 文件，大小不超过 1 MiB。用下面的标记引用文件的绝对路径；标记必须单独成段，不放进代码围栏：

```text
visualize{"path":"/absolute/path/card.html","title":"交互卡片"}
```

月历、桌面布局等需要更大横向空间的内容，可以加 `"mode":"wide"`。宽版可以超出正文列，最多 1024 CSS 像素；窄屏上不会超出聊天区。普通卡片不写 `mode`。

```text
visualize{"path":"/absolute/path/card.html","title":"月历","mode":"wide"}
```

脚本只能操作预览自己的文档。依赖需要内嵌，沙箱不访问网络、父页面 DOM 或原生 API，也不读取远端工作区文件。普通 HTML 代码围栏只展示源码；交互预览不需要安装应用插件。
