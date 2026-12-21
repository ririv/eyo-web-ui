---
name: chat-rendering
description: Format rich chat replies using the app's built-in renderers. Use for KaTeX math (inline $...$ or display $$ blocks), Markdown tables and code, ECharts data charts, Mermaid diagrams, inline or block SVG, and local interactive HTML previews.
metadata:
  origin: frontend
---

# Chat Rendering

This skill covers content in the reply, not app UI or plugin development. Put the chosen syntax in the message itself. Use ordinary Markdown when it is enough; choose richer formats when the user asks for them or they make the answer easier to understand.

- Use Markdown headings, lists, and tables for structure and short comparisons. Use language-tagged code fences for source code.
- Use KaTeX-compatible LaTeX for equations; do not turn equations into images or code blocks just to display them.
- Use ECharts for numeric trends and distributions, Mermaid for relationships and sequences, and SVG for custom illustrations or icons.
- Use a local HTML preview only when the user needs interaction, such as a small calculator.

## Math: KaTeX

- Write inline math as `$...$` within a sentence. For display math, put opening and closing `$$` on separate lines, with blank lines separating the block from surrounding prose.
- For multiple aligned lines, put `\begin{aligned} ... \end{aligned}` inside the display block. Do not use `\(...\)`, `\[...\]`, or a `math` code fence for rendering; they do not produce math in this chat. Escape literal dollar signs as `\$`.

The fence below shows the Markdown source. Emit its contents directly, without the fence, in the answer:

```markdown
The energy is $E = mc^2$.

$$
\sum_{k=1}^{n} k = \frac{n(n+1)}{2}
$$
```

## Data charts: ECharts

- Use ECharts for line, bar, scatter, proportion, heatmap, and combination charts.
- Put a plain ECharts `option` JSON object in an `echarts` fence. Do not wrap it in an `option` field or include JavaScript, functions, comments, or trailing commas.
- Prefer existing reliable data. If it needs aggregation, computation, or sampling, use the execution tools available to the current session first and inline only the chart data in `dataset.source` or `series[].data`. Do not invent missing values or embed the entire raw dataset.
- Label axes and units. Use `tooltip` for tap-to-inspect data points and a legend for multiple series when useful. Do not enable drag interactions by default when they would compete with vertical chat scrolling.
- Do not use in-chart links, image resources, HTML data views, browser downloads, or regular-expression filters. Keep each configuration under 256 Ki UTF-16 code units.

```echarts
{
  "tooltip": { "trigger": "axis", "triggerOn": "mousemove|click" },
  "xAxis": { "type": "category", "data": ["Jan", "Feb", "Mar"] },
  "yAxis": { "type": "value", "name": "Orders" },
  "series": [{ "type": "line", "data": [120, 156, 143] }]
}
```

## Structural diagrams: Mermaid (Pele)

- Use a `mermaid` fence with standard Mermaid syntax for flowcharts, sequence diagrams, state diagrams, and relationships. Pele is the renderer, not a separate language tag.
- Keep node labels short. Prefer a top-down layout for long flows. The frontend relayouts to fit the container, but does not change the direction declared in the source.
- Do not rely on diagram links, external images, HTML tags, or click callbacks.

```mermaid
flowchart TD
  A[Load data] --> B[Aggregate by month]
  B --> C[Plot the trend]
```

## Vector graphics: SVG

- Use SVG for schematics, icons, simple illustrations, annotations, and layouts that ECharts and Mermaid cannot express well. Prefer ECharts for numerical charts and Mermaid for flows and relationships.
- Write `<svg>…</svg>` directly in the reply. Code fences display SVG as source. Leave a blank line before and after a standalone SVG to render it as a block. Inline SVG renders as an icon and matches text height when no size is set.
- Set `viewBox` on block SVG so it scales proportionally with the chat width. Omit `width` to fill the content width. Do not put blank lines inside the graphic.
- Completed elements render as they stream in. Write background before foreground, broad shapes before details, and referenced gradients or markers in `<defs>` before using them.
- Prefer `currentColor` for strokes and text so they follow the theme. Choose fills that remain legible on both light and dark backgrounds.
- Use only inline shapes, gradients, patterns, clips, masks, filters, `<style>`, and SMIL animation. `<style>` does not apply to inline icons. Scripts, event attributes, links, `<image>`, `<foreignObject>`, external resources, and `href`/`url()` references other than `#id` are stripped.

Example (write directly in the reply):

<svg viewBox="0 0 240 120" xmlns="http://www.w3.org/2000/svg">
  <rect x="20" y="30" width="80" height="60" rx="10" fill="#60a5fa"/>
  <path d="M110 60 H150" stroke="currentColor" stroke-width="3"/>
  <circle cx="190" cy="60" r="30" fill="#f59e0b"/>
  <text x="120" y="112" text-anchor="middle" font-size="14" fill="currentColor">Input → Output</text>
</svg>

## Interactive HTML preview

When you can write files on the device running the app, save self-contained UTF-8 HTML to a local `.html` or `.htm` file (at most 1 MiB). Refer to its absolute path with the following marker on its own paragraph, outside code fences:

```text
visualize{"path":"/absolute/path/card.html","title":"Interactive card"}
```

For content that needs more room, such as a month calendar or a desktop layout, add `"mode":"wide"`. It can extend beyond the text column up to 1,024 CSS pixels, but stays inside the chat pane on narrow screens. Omit `mode` for ordinary cards.

```text
visualize{"path":"/absolute/path/card.html","title":"Month calendar","mode":"wide"}
```

Scripts may update the preview's own document. Embed dependencies; the sandbox has no network access, parent DOM, or native APIs. It does not read remote workspace files. A plain HTML code fence shows source, not a live preview. No application plugin is needed.
