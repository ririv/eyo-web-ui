import {
  MOCK_CALCULATOR_HTML_PATH,
  MOCK_INTERACTIVE_HTML_PATH,
  MOCK_MISSING_HTML_PATH,
} from '$lib/interactivePreview/mock';
import { ChatRenderItemType, type ChatRenderItem } from '@ririv/agent-ui';
import * as m from '$lib/paraglide/messages.js';
import { MockAction } from '../actions';
import { mockPatchFromRenderItems } from '../fixtures';
import {
  activeSession,
  appendRenderItem,
  delay,
  type MockScenarioContext,
  mockScenarioCases,
  type MockScenarioEntry,
} from './scenarioContext';

const contrastStripesUrl = new URL('../assets/contrast-stripes.svg', import.meta.url).href;

async function streamAgentMessage(
  ctx: MockScenarioContext,
  text: string,
  chunkSize: number,
  intervalMs: number,
) {
  const msgId = Date.now().toString();
  const turnStartedAtMs = activeSession(ctx)?.session.currentTurnStartedAtMs ?? Date.now();
  appendRenderItem(
    ctx,
    {
      type: ChatRenderItemType.AgentMessage,
      data: {
        id: msgId,
        content: '',
        isStreaming: true,
        phase: 'final_answer',
      },
    },
    { agentTurnRunning: true, currentTurnStartedAtMs: turnStartedAtMs },
  );

  let remaining = text;
  let currentText = '';
  const interval = window.setInterval(() => {
    if (remaining.length > 0) {
      currentText += remaining.slice(0, chunkSize);
      remaining = remaining.slice(chunkSize);
      ctx.updateRenderItem(msgId, (item) => {
        if (item.type === ChatRenderItemType.AgentMessage) {
          item.data.content = currentText;
        }
        return item;
      });
      return;
    }

    window.clearInterval(interval);
    ctx.updateRenderItem(msgId, (item) => {
      if (item.type === ChatRenderItemType.AgentMessage) {
        item.data.isStreaming = false;
        item.data.turnCompletedAtMs = Date.now();
      }
      return item;
    });
    ctx.updateSession({
      agentTurnRunning: false,
      currentTurnId: null,
      currentTurnStartedAtMs: null,
    });
  }, intervalMs);
}

async function streamMermaidDiagram(ctx: MockScenarioContext) {
  const msgId = crypto.randomUUID();
  const turnStartedAtMs = Date.now();
  // 模拟一次独立问答，避免把新图表追加到已经有最终回复的旧轮次。
  appendRenderItem(ctx, {
    type: ChatRenderItemType.UserMessage,
    data: { id: crypto.randomUUID(), content: 'Mermaid', turnStartedAtMs },
  });
  appendRenderItem(
    ctx,
    {
      type: ChatRenderItemType.AgentMessage,
      data: {
        id: msgId,
        content: '',
        isStreaming: true,
        phase: 'final_answer',
      },
    },
    { agentTurnRunning: true, currentTurnStartedAtMs: turnStartedAtMs },
  );

  const prefix = '## Streaming Mermaid Diagram\n\n```mermaid\n';
  const lines = [
    'flowchart TD',
    '    A[User sends prompt] --> B[Parse markdown stream]',
    '    B --> C{Inside fenced code?}',
    '    C -- No --> D[Render normal markdown]',
    '    C -- Yes --> E{Language is mermaid?}',
    '    E -- No --> F[Render code block]',
    '    E -- Yes --> G[Update Mermaid source]',
    '    G --> H{Source parses now?}',
    '    H -- No --> I[Keep previous diagram]',
    '    H -- Yes --> J[Render latest SVG]',
    '    I --> K[Wait for next chunk]',
    '    J --> K',
    '    K --> L{Stream finished?}',
    '    L -- No --> B',
    '    L -- Yes --> M[Finalize markdown block]',
    '    M --> N[Render final response]',
  ];
  let diagram = '';

  for (const line of lines) {
    diagram += `${line}\n`;
    ctx.updateRenderItem(msgId, (item) => {
      if (item.type === ChatRenderItemType.AgentMessage) {
        item.data.content = `${prefix}${diagram}`;
      }
      return item;
    });
    await delay(500);
  }

  ctx.updateRenderItem(msgId, (item) => {
    if (item.type === ChatRenderItemType.AgentMessage) {
      item.data.content = [
        `${prefix}${diagram}\`\`\``,
        '',
        '\`\`\`mermaid',
        'sequenceDiagram',
        'participant U as User',
        'participant A as Agent',
        'participant R as Renderer',
        'U->>A: Request a diagram',
        'A->>R: Parse the request and render the chart with the available width',
        'R-->>U: Display the resulting chart',
        '\`\`\`',
      ].join('\n');
      item.data.isStreaming = false;
      item.data.turnCompletedAtMs = Date.now();
    }
    return item;
  });
  ctx.updateSession({ agentTurnRunning: false, currentTurnId: null, currentTurnStartedAtMs: null });
}

function showMessageEdit(ctx: MockScenarioContext) {
  const now = Date.now();
  ctx.updateSession({
    agentTurnRunning: false,
    currentTurnId: null,
    ...mockPatchFromRenderItems([
      {
        type: ChatRenderItemType.UserMessage,
        data: { id: `edit-u1-${now}`, content: '1' },
      },
      {
        type: ChatRenderItemType.AgentMessage,
        data: {
          id: `edit-a1-${now}`,
          content: '可以，我会先给出一个迭代实现。',
          isStreaming: false,
          phase: 'final_answer',
        },
      },
      {
        type: ChatRenderItemType.UserMessage,
        data: { id: `edit-u2-${now}`, content: '第二轮：加上命令行参数解析。' },
      },
      {
        type: ChatRenderItemType.AgentMessage,
        data: {
          id: `edit-a2-${now}`,
          content: '已加入 argparse，并保留默认输出前 10 项。',
          isStreaming: false,
          phase: 'final_answer',
        },
      },
      {
        type: ChatRenderItemType.UserMessage,
        data: { id: `edit-u3-${now}`, content: '第三轮：再加单元测试。' },
      },
      {
        type: ChatRenderItemType.AgentMessage,
        data: {
          id: `edit-a3-${now}`,
          content: '测试已补充。现在你可以悬停任意用户消息，点击编辑按钮观察效果。',
          isStreaming: false,
          phase: 'final_answer',
        },
      },
    ]),
  });
}

export const messageScenarios = [
  [
    MockAction.LongConversation,
    (ctx, _active) => {
      {
        const items: ChatRenderItem[] = [];
        for (let index = 1; index <= 1_000; index += 1) {
          items.push(
            {
              type: ChatRenderItemType.UserMessage,
              data: { id: `long-user-${index}`, content: `请检查第 ${index} 轮的实现。` },
            },
            {
              type: ChatRenderItemType.AgentMessage,
              data: {
                id: `long-agent-${index}`,
                content: `第 ${index} 轮已检查。\n\n这里保留一段较长的正文，用于观察长对话滚动、输入响应和流式更新时的表现。`,
                isStreaming: false,
                phase: 'final_answer',
              },
            },
          );
        }
        ctx.updateSession({
          ...mockPatchFromRenderItems(items),
          agentTurnRunning: false,
          currentTurnId: null,
          currentTurnStartedAtMs: null,
        });
        return;
      }
    },
  ],
  [
    MockAction.StreamAgentMessage,
    (ctx, _active) => {
      void streamAgentMessage(
        ctx,
        'I am currently processing your request. Please wait a moment while I gather all the necessary information.',
        5,
        100,
      );
    },
  ],
  [
    MockAction.AgentMessage,
    (ctx, _active) => {
      appendRenderItem(ctx, {
        type: ChatRenderItemType.AgentMessage,
        data: {
          id: Date.now().toString(),
          content: 'This is a static mock message from the agent.',
          isStreaming: false,
          phase: 'final_answer',
        },
      });
    },
  ],
  [
    MockAction.StaticRichContent,
    (ctx, _active) => {
      appendRenderItem(ctx, {
        type: ChatRenderItemType.AgentMessage,
        data: {
          id: Date.now().toString(),
          content:
            "# Rich Content Test\n\nThis is a message with **Markdown** support.\n\n- List item 1\n- List item 2\n\n```Python\nprint('Hello world')\n```",
          isStreaming: false,
          phase: 'final_answer',
        },
      });
    },
  ],
  [
    MockAction.HighContrastBackground,
    (ctx, _active) => {
      appendRenderItem(ctx, {
        type: ChatRenderItemType.AgentMessage,
        data: {
          id: crypto.randomUUID(),
          content: `![${m.mock_high_contrast_stripes()}](${contrastStripesUrl})`,
          isStreaming: false,
          phase: 'final_answer',
        },
      });
    },
  ],
  ...mockScenarioCases(
    [
      MockAction.InteractiveHtml,
      MockAction.InteractiveHtmlFailure,
      MockAction.InteractiveCalculator,
    ],
    (ctx, _active, _payload, action) => {
      const path = {
        [MockAction.InteractiveHtml]: MOCK_INTERACTIVE_HTML_PATH,
        [MockAction.InteractiveHtmlFailure]: MOCK_MISSING_HTML_PATH,
        [MockAction.InteractiveCalculator]: MOCK_CALCULATOR_HTML_PATH,
      }[action];
      const previews = action === MockAction.InteractiveHtml
        ? [{ path, title: m.mock_interactive_preview() }, { path, title: m.mock_interactive_preview_wide(), mode: 'wide' }]
        : [{ path }];
      const request = {
        [MockAction.InteractiveHtml]: m.mock_interactive_preview,
        [MockAction.InteractiveHtmlFailure]: m.mock_interactive_preview_failure,
        [MockAction.InteractiveCalculator]: m.mock_interactive_calculator,
      }[action];
      appendRenderItem(ctx, {
        type: ChatRenderItemType.UserMessage,
        data: { id: crypto.randomUUID(), content: request(), turnStartedAtMs: Date.now() },
      });
      appendRenderItem(ctx, {
        type: ChatRenderItemType.AgentMessage,
        data: {
          id: crypto.randomUUID(),
          content: previews.map((preview) => `visualize${JSON.stringify(preview)}`).join('\n\n'),
          isStreaming: false,
          phase: 'final_answer',
        },
      });
    },
  ),
  [
    MockAction.StreamRichContent,
    (ctx, _active) => {
      void streamAgentMessage(
        ctx,
        [
          '## Streaming Rich Content',
          '',
          'This paragraph keeps growing within the same line until it reaches the edge and wraps onto another line. It keeps going long enough to wrap more than once on a phone.',
          '',
          'I am now generating a code block:',
          '',
          '```typescript',
          "const message = 'Hello from Agent';",
          'console.log(message);',
          '```',
          '',
          'And some *emphasis*.',
        ].join('\n'),
        8,
        150,
      );
    },
  ],
  [
    MockAction.StreamMath,
    (ctx, _active) => {
      const wide = Array.from({ length: 16 }, (_, i) => `a_{${i}}x^{${i}}`).join(' + ');
      appendRenderItem(ctx, {
        type: ChatRenderItemType.UserMessage,
        data: {
          id: crypto.randomUUID(),
          content: ['气泡里的行内公式 $a^2+b^2=c^2$，以及：', '', '$$', '\\frac{a}{b}', '$$'].join('\n'),
          turnStartedAtMs: Date.now(),
        },
      });
      void streamAgentMessage(
        ctx,
        [
          '## 数学公式流式输出',
          '',
          '行内公式：$E = mc^2$',
          '',
          `长行内公式：$P(x) = ${wide}$，可以横向滚动。`,
          '',
          '块级公式：',
          '',
          '$$',
          '\\sum_{k=1}^{n} k = \\frac{n(n+1)}{2}',
          '$$',
          '',
          '多行对齐公式：',
          '',
          '$$',
          '\\begin{aligned}',
          'f(x) &= x^2 + 2x + 1 \\\\',
          "f'(x) &= 2x + 2",
          '\\end{aligned}',
          '$$',
          '',
          '$$',
          `P(x) = ${wide}`,
          '$$',
          '',
          '公式输出完成。',
        ].join('\n'),
        2,
        100,
      );
    },
  ],
  [
    MockAction.StreamMermaidDiagram,
    (ctx, _active) => {
      void streamMermaidDiagram(ctx);
    },
  ],
  [
    MockAction.StreamECharts,
    (ctx, _active) => {
      appendRenderItem(ctx, {
        type: ChatRenderItemType.UserMessage,
        data: { id: crypto.randomUUID(), content: m.mock_echarts(), turnStartedAtMs: Date.now() },
      });
      const option = {
        tooltip: { trigger: 'axis', triggerOn: 'mousemove|click' },
        legend: { bottom: 4 },
        grid: { top: 16, right: 16, bottom: 56, left: 38 },
        dataset: { source: [
          ['Month', '2025', '2026'],
          ['01', 90, 115], ['02', 104, 130], ['03', 110, 128],
          ['04', 116, 155], ['05', 140, 169], ['06', 148, 182],
        ] },
        xAxis: { type: 'category' },
        yAxis: { type: 'value' },
        series: [{ type: 'bar' }, { type: 'line', smooth: true }],
      };
      void streamAgentMessage(ctx, ['```echarts', JSON.stringify(option, null, 2), '```'].join('\n'), 36, 45);
    },
  ],
  [
    MockAction.StreamSvg,
    (ctx, _active) => {
      appendRenderItem(ctx, {
        type: ChatRenderItemType.UserMessage,
        data: { id: crypto.randomUUID(), content: m.mock_svg(), turnStartedAtMs: Date.now() },
      });
      const content = [
        '下面直接在正文中挂载 SVG：',
        '',
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" width="320" height="180">',
        '  <style>.label { font: 600 14px system-ui, sans-serif; fill: currentColor; }</style>',
        '  <defs>',
        '    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">',
        '      <stop offset="0" stop-color="#60a5fa" stop-opacity="0.35"/>',
        '      <stop offset="1" stop-color="#60a5fa" stop-opacity="0"/>',
        '    </linearGradient>',
        '  </defs>',
        '  <rect x="8" y="8" width="304" height="164" rx="16" fill="url(#sky)" stroke="currentColor" stroke-opacity="0.2"/>',
        '  <circle cx="250" cy="52" r="20" fill="#fbbf24"/>',
        '  <path d="M8 150 L80 90 L130 130 L190 70 L312 150 Z" fill="currentColor" fill-opacity="0.18"/>',
        '  <path d="M8 150 L80 90 L130 130 L190 70 L312 150" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>',
        '  <text class="label" x="24" y="36">Streaming SVG</text>',
        '</svg>',
        '',
        '行内图标 <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/></svg> 跟随文字大小。',
      ].join('\n');
      void streamAgentMessage(ctx, content, 6, 50);
    },
  ],
  [
    MockAction.ShowMessageEdit,
    (ctx, _active) => {
      showMessageEdit(ctx);
    },
  ],
] satisfies readonly MockScenarioEntry[];
