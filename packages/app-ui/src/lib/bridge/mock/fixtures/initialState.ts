import { ExecStatus, ChatRenderItemType } from '@ririv/agent-ui';
import type { MockUiState } from '$lib/bridge/mock/state';
import { createMockAgentTree } from './agentTree';
import { MOCK_ANDROID_SCREENSHOT_ID, MOCK_TOOL_EXAMPLES_ANCHOR } from './androidTools';
import {
  commandResultStateItems,
  guardianReviewAttachmentStateItems,
  requestUserInputStateItems,
} from './eventStates';
import { createMockSession } from './session';
import { MOCK_DEEPSEEK_SEARCH_CALL_ID, MOCK_DEEPSEEK_SEARCH_QUERY } from './webSearchCall';
import { providerIconAsset } from '$lib/components/controls/providerIconAssets';
import { formatConversationDeepLink } from '$lib/navigation/conversationDeepLink';
import screenshotFixture from '../assets/example-photo.jpg?inline';
import pureWhiteImage from '../assets/pure-white.svg?no-inline';
import pureBlackImage from '../assets/pure-black.svg?no-inline';
import { MOCK_OUTSIDE_IMAGE_PATH, MOCK_OUTSIDE_PREVIEW_PATH } from '../files/filePreview';
import { MOCK_REMOTE_WORKSPACE } from './remoteWorkspace';
import { MOCK_MINIMAX_REASONING } from './modelList';
import * as m from '$lib/paraglide/messages.js';

import { MOCK_PRIMARY_THREAD_ID } from './threadIds';
export { MOCK_PRIMARY_THREAD_ID } from './threadIds';

export function createInitialMockState(): MockUiState {
  // 让开始和完成跨分钟，便于在只展示时分的页脚核对。
  const firstTurnStartedAtMs = Math.floor(Date.now() / 60_000) * 60_000 - 4 * 60_000 - 6_000;
  const firstTurnDurationMs = 12_400;
  const completedTurnStartedAtMs = Date.now() - 30_000;
  const completedTurnDurationMs = 4_200;
  const primaryThreadId = MOCK_PRIMARY_THREAD_ID;
  const runningThreadId = 'mock-running-thread-id';
  const pendingThreadId = 'mock-pending-thread-id';
  const completedThreadId = 'mock-completed-thread-id';
  const primaryCwd = '/sdcard/Folders/workspace';
  const pendingUserInput = {
    id: 'mock-pending-input-1',
    questions: [
      {
        id: 'target-env',
        header: '目标环境',
        question: '请选择要继续部署的环境',
        options: [
          { label: '预发环境', description: '先在预发环境验证' },
          { label: '生产环境', description: '直接发布到线上' },
        ],
        isOther: false,
        isSecret: false,
      },
    ],
  };
  const fixedAgentTree = createMockAgentTree(primaryThreadId, primaryCwd, 'fixed-agent-demo', 'completed');
  const runningSession = createMockSession(
    runningThreadId,
    'Agent 生成中',
    'Just now',
    [
      {
        type: ChatRenderItemType.UserMessage,
        data: {
          id: 'running-user-1',
          content: '继续生成一个用于观察运行状态的回复。',
          turnStartedAtMs: Date.now(),
        },
      },
      {
        type: ChatRenderItemType.AgentMessage,
        data: {
          id: 'running-agent-1',
          isStreaming: true,
          phase: 'commentary',
          content: '正在处理固定 Mock 场景',
        },
      },
    ],
    primaryCwd,
    { type: 'root' },
    { type: 'none' },
  );
  runningSession.agentTurnRunning = true;
  runningSession.currentTurnId = runningSession.turns.at(-1)?.id ?? null;
  runningSession.currentTurnStartedAtMs = Date.now();
  const runningTurn = runningSession.turns.at(-1);
  if (!runningTurn) throw new TypeError('运行态 mock 缺少消息轮次');
  runningTurn.status = 'inProgress';
  runningTurn.completedAt = null;
  runningTurn.durationMs = null;
  // 摘要和正文使用不同文本，便于检查它们没有被合并到同一展示位置。
  runningTurn.items.push({
    type: 'reasoning',
    id: 'running-reasoning-1',
    summary: ['**检查输入区与移动端布局**'],
    content: ['这段是固定 Mock 的 content，用于检查推理详情；状态栏应独立显示 summary。'],
  });
  const remotePreviewSession = createMockSession(
    MOCK_REMOTE_WORKSPACE.threadId, m.mock_remote_preview_conversation(), 'Just now', [{
      type: ChatRenderItemType.AgentMessage,
      data: {
        id: 'mock-remote-preview-answer',
        isStreaming: false,
        phase: 'final_answer',
        content: m.mock_remote_preview_message(),
      },
    }], MOCK_REMOTE_WORKSPACE.root, { type: 'root' }, { type: 'none' },
  );
  remotePreviewSession.sessionItem.projectId = MOCK_REMOTE_WORKSPACE.projectId;
  remotePreviewSession.sessionItem.primaryEnvironmentId = MOCK_REMOTE_WORKSPACE.environmentId;
  const minimaxReasoning = createMockSession(
    MOCK_MINIMAX_REASONING.threadId,
    m.mock_minimax_reasoning_conversation(),
    'Just now',
    [{
      type: ChatRenderItemType.AgentMessage,
      data: {
        id: 'mock-minimax-reasoning-guide',
        phase: 'final_answer',
        isStreaming: false,
        content: m.mock_minimax_reasoning_message(),
      },
    }],
    primaryCwd,
    { type: 'root' },
    { type: 'none' },
  );
  const { model, modelProvider } = MOCK_MINIMAX_REASONING;
  minimaxReasoning.sessionItem.modelIdentity = { model, modelProvider };
  const state: MockUiState = {
    view: {
      activeSessionId: primaryThreadId,
    },
    sessions: {
      [remotePreviewSession.sessionItem.threadId]: remotePreviewSession,
      [MOCK_MINIMAX_REASONING.threadId]: minimaxReasoning,
      [primaryThreadId]: createMockSession(
        primaryThreadId,
        'Fibonacci Calculation',
        'Just now',
        [
          // 模拟有完整回复的截图轮次：截图与思考同属工作过程。
          {
            type: ChatRenderItemType.UserMessage,
            data: {
              id: 'screenshot-user-1',
              content: '截一张当前屏幕。',
              turnStartedAtMs: firstTurnStartedAtMs - 60_000,
            },
          },
          {
            type: ChatRenderItemType.Reasoning,
            data: {
              id: 'screenshot-reasoning-1',
              summary: ['准备截取当前屏幕'],
              content: '',
              isStreaming: false,
            },
          },
          {
            type: ChatRenderItemType.ClientToolCall,
            data: {
              id: MOCK_ANDROID_SCREENSHOT_ID,
              namespace: 'android_screen',
              tool: 'screenshot',
              status: ExecStatus.Success,
              presentation: { type: 'generic', arguments: {} },
              output: JSON.stringify({ width: 420, height: 280, coordinateSpace: 'normalizedContent' }),
              imageUrls: [screenshotFixture],
              durationMs: 1_200,
            },
          },
          {
            type: ChatRenderItemType.AgentMessage,
            data: {
              id: 'screenshot-final-1',
              content: [
                '已截取当前屏幕。',
                `![#FFFFFF](<${pureWhiteImage}>)`,
                `![#000000](<${pureBlackImage}>)`,
              ].join('\n\n'),
              phase: 'final_answer',
              isStreaming: false,
            },
          },
          {
            type: ChatRenderItemType.ModelSwitch,
            data: { id: 'mock-model-switch-2', modelName: 'DeepSeek Flash', icon: providerIconAsset('deepseek', 'color') },
          },
          {
            type: ChatRenderItemType.UserMessage,
            data: {
              id: '1',
              content: 'Can you help me write a Python script to calculate Fibonacci sequence?',
              turnStartedAtMs: firstTurnStartedAtMs,
            },
          },
          {
            type: ChatRenderItemType.Reasoning,
            data: {
              id: '2',
              summary: ['**比较 Fibonacci 的递归与迭代方案**'],
              // 正文远超限高，手动展开后验证独立滚动和边界接力。
              content: Array.from(
                { length: 30 },
                (_, index) =>
                  `Step ${index + 1}: I need to understand if you want a recursive or iterative approach. Recursion reads closer to the definition but repeats work exponentially; iteration keeps two running values and finishes in linear time with constant memory.`,
              ).join('\n\n'),
              isStreaming: false,
            },
          },
          {
            type: ChatRenderItemType.AgentMessage,
            data: {
              id: '3',
              isStreaming: false,
              phase: 'commentary',
              content: [
                'Sure! Here is an efficient iterative implementation in Python.',
                '',
                'Inline code example: `target/release/ui_ws_server` should render without visible backticks or bold weight.',
                '',
                'This paragraph is intentionally longer so the mock can show real wrapping behavior. On a narrow mobile viewport it should wrap into multiple visual lines without making the answer feel overly loose. On desktop it should still read like normal prose rather than a stretched document.',
                '',
                'Here is a markdown link: [Go to Google](https://google.com) (which should have NO underline by default, only changing color on hover). And here is an explicit underlined text: <u>Underlined Text</u> (which must independently show its underline, distinct from the link styling).',
                '',
                'The second paragraph checks the vertical rhythm between adjacent paragraphs. It should be clearly separated from the previous paragraph, but not so far away that the message looks fragmented.',
                '',
                '这是一段中文长文本，用来观察中文在移动端窄屏里的自然换行效果。这里不依赖英文空格断词，所以行距如果过大，会比英文段落更明显地显得松散；如果过小，又会让多行中文看起来发闷。',
                '',
                '第二段中文用于检查段落之间的距离。它应该和上一段有清晰的分隔，但不应该像两块完全无关的内容。我们希望它更像聊天回复，而不是传统文档排版。',
                '',
                '- The first list item is long enough to wrap and should stay visually attached to its bullet.',
                '- The second list item should sit close to the first one.',
                '- The third list item checks whether list spacing matches the surrounding prose.',
                '- 中文列表项也需要测试，尤其是很长的时候会自然换行，换行后的文本应该仍然属于同一个项目。',
                '- 第二个中文列表项用于观察相邻列表项之间是否太松。',
                '',
                '> A compact quote block should not create a large vertical gap around itself.',
                '',
                '> 这是一段中文引用，主要用来检查引用块的行距和上下间距是否和普通段落协调。',
                '',
                'The recurrence is $F_n = F_{n-1} + F_{n-2}$, with the base cases shown below:',
                '',
                '$$',
                'F_0 = 0,\\quad F_1 = 1',
                '$$',
                '',
                'The following wide table is used to inspect horizontal overflow on narrow screens:',
                '',
                '| Implementation | Time complexity | Space complexity | Input constraints | Error handling | Runtime environment | Verification command | Delivery status |',
                '| --- | --- | --- | --- | --- | --- | --- | --- |',
                '| Iterative sequence builder | `O(n)` linear traversal | `O(n)` result storage | Non-negative integer up to 100,000 | Rejects invalid numeric input with a clear message | Python 3.12 on Android and desktop | `python -m pytest test_fibonacci.py -q` | Implemented and verified locally |',
                '| Constant-space calculator | `O(n)` linear traversal | `O(1)` auxiliary storage | Non-negative integer up to 1,000,000 | Returns a typed validation result | CPython and compatible embedded runtimes | `python fibonacci.py --verify-large-input` | Planned for a later iteration |',
                '',
                '```Python',
                'def fibonacci(n):',
                '    if n <= 0:',
                '        return []',
                '    elif n == 1:',
                '        return [0]',
                '    ',
                '    sequence = [0, 1]',
                '    while len(sequence) < n:',
                '        next_val = sequence[-1] + sequence[-2]',
                '        sequence.append(next_val)',
                '    return sequence',
                '',
                '# Example usage',
                'print(fibonacci(10))',
                '```',
                '',
                'Here is a fixed diff block for checking Markdown diff rendering:',
                '',
                '```diff',
                'diff --git a/fibonacci.py b/fibonacci.py',
                'index 1f2a3b4..5c6d7e8 100644',
                '--- a/fibonacci.py',
                '+++ b/fibonacci.py',
                '@@ -1,8 +1,10 @@',
                ' def fibonacci(n):',
                '     if n <= 0:',
                '         return []',
                '+    if n == 1:',
                '+        return [0]',
                ' ',
                '     sequence = [0, 1]',
                '-    for _ in range(n):',
                '+    while len(sequence) < n:',
                '         sequence.append(sequence[-1] + sequence[-2])',
                '     return sequence',
                '```',
              ].join('\n'),
            },
          },
          {
            type: ChatRenderItemType.Exec,
            data: {
              id: '4',
              command: 'python fibonacci.py',
              commandActions: [{ type: 'unknown', command: 'python fibonacci.py' }],
              guardianReview: {
                id: 'guardian-1',
                status: 'approved',
                action: {
                  type: 'command',
                  command: 'python fibonacci.py',
                  cwd: '/sdcard/Folders/MyFolder',
                },
                rationale: 'Command only runs the generated local Python file.',
              },
              cwd: '/sdcard/Folders/MyFolder',
              status: ExecStatus.Success,
              output: '[0, 1, 1, 2, 3, 5, 8, 13, 21, 34]\n',
              durationMs: 1_200,
              exitCode: 0,
            },
          },
          {
            type: ChatRenderItemType.Exec,
            data: {
              id: 'terminal-long-output',
              command: 'python terminal-scroll-demo.py',
              commandActions: [{ type: 'unknown', command: 'python terminal-scroll-demo.py' }],
              cwd: '/sdcard/Folders/MyFolder',
              status: ExecStatus.Success,
              output: Array.from({ length: 120 }, (_, index) =>
                `[${String(index + 1).padStart(3, '0')}/120] terminal scroll sample`,
              ).join('\n'),
              durationMs: 2_400,
              exitCode: 0,
            },
          },
          {
            type: ChatRenderItemType.FileChange,
            data: {
              id: 'patch-1',
              status: ExecStatus.Success,
              fileCount: 6,
              changes: [
                {
                  path: 'fibonacci.py',
                  kind: { type: 'update' },
                  diff: [
                    '@@',
                    '     while len(sequence) < n:',
                    '         next_val = sequence[-1] + sequence[-2]',
                    '         sequence.append(next_val)',
                    '-',
                    '-# Example usage',
                    '-print(fibonacci(10))',
                    '+    return sequence',
                  ].join('\n'),
                },
                {
                  path: 'tests/test_fibonacci.py',
                  kind: { type: 'add' },
                  diff: [
                    'from fibonacci import fibonacci',
                    '',
                    'def test_fibonacci_sequence():',
                    '    assert fibonacci(7) == [0, 1, 1, 2, 3, 5, 8]',
                  ].join('\n'),
                },
                {
                  path: 'README.md',
                  kind: { type: 'update' },
                  diff: '@@\n+## Fibonacci example',
                },
                {
                  path: 'pyproject.toml',
                  kind: { type: 'update' },
                  diff: '@@\n+test = ["pytest"]',
                },
                {
                  path: 'src/sequence.py',
                  kind: { type: 'add' },
                  diff: 'from fibonacci import fibonacci',
                },
                {
                  path: 'tests/conftest.py',
                  kind: { type: 'add' },
                  diff: '# Shared test fixtures',
                },
              ],
              guardianReview: {
                id: 'guardian-patch-1',
                status: 'approved',
                action: {
                  type: 'applyPatch',
                  cwd: '/sdcard/Folders/MyFolder',
                  files: [
                    '/sdcard/Folders/MyFolder/fibonacci.py',
                    '/sdcard/Folders/MyFolder/tests/test_fibonacci.py',
                    '/sdcard/Folders/MyFolder/README.md',
                    '/sdcard/Folders/MyFolder/pyproject.toml',
                    '/sdcard/Folders/MyFolder/src/sequence.py',
                    '/sdcard/Folders/MyFolder/tests/conftest.py',
                  ],
                },
                rationale:
                  'Patch only updates the generated Fibonacci implementation and its test.',
              },
              output: '',
            },
          },
          {
            type: ChatRenderItemType.WebSearch,
            data: {
              id: 'web-1',
              actionType: 'search',
              detail: 'iterative fibonacci python',
              results: [
                { url: 'https://docs.python.org/3/tutorial/introduction.html#first-steps-towards-programming', title: 'An Informal Introduction to Python — First Steps Towards Programming' },
                { url: 'https://docs.python.org/3/tutorial/controlflow.html#for-statements', title: 'More Control Flow Tools — for Statements' },
                { url: 'https://docs.python.org/3/tutorial/controlflow.html#defining-functions', title: 'More Control Flow Tools — Defining Functions' },
                { url: 'https://docs.python.org/3/tutorial/datastructures.html#more-on-lists', title: 'Data Structures — More on Lists' },
                { url: 'https://docs.python.org/3/library/stdtypes.html#sequence-types-list-tuple-range', title: 'Built-in Types — Sequence Types' },
                { url: 'https://docs.python.org/3/library/itertools.html', title: 'itertools — Functions creating iterators for efficient looping' },
              ],
            },
          },
          {
            type: ChatRenderItemType.WebSearch,
            data: {
              id: MOCK_DEEPSEEK_SEARCH_CALL_ID,
              actionType: 'search',
              detail: MOCK_DEEPSEEK_SEARCH_QUERY,
              results: [],
            },
          },
          {
            type: ChatRenderItemType.WebSearch,
            data: {
              id: 'web-2',
              actionType: 'openPage',
              detail: 'https://docs.python.org/3/tutorial/',
              results: [],
            },
          },
          {
            type: ChatRenderItemType.WebSearch,
            data: {
              id: 'web-3',
              actionType: 'findInPage',
              detail: 'list append · https://docs.python.org/3/tutorial/datastructures.html',
              results: [],
            },
          },
          {
            type: ChatRenderItemType.McpToolCall,
            data: {
              id: 'mcp-docs-1',
              server: 'docs',
              environmentId: null,
              tool: 'lookup',
              arguments: { query: 'iterative Fibonacci' },
              state: {
                type: 'completed',
                result: {
                  content: [
                    {
                      type: 'text',
                      text: 'Found the project note about iterative Fibonacci examples.',
                    },
                  ],
                  structuredContent: {
                    path: 'README.md',
                    line: 18,
                  },
                },
                durationMs: 125_000,
              },
              guardianReview: {
                id: 'guardian-mcp-docs-1',
                status: 'approved',
                action: {
                  type: 'mcpToolCall',
                  server: 'docs',
                  toolName: 'lookup',
                },
                rationale: '固定 Mock 用于展示 MCP 工具的自动审批徽标与耗时。',
              },
            },
          },
          {
            type: ChatRenderItemType.Sleep,
            data: {
              id: 'sleep-1',
              durationMs: 30_000,
            },
          },
          {
            type: ChatRenderItemType.Exec,
            data: {
              id: 'running-command-shimmer-1',
              command: 'npm run test -- --coverage --runInBand --reporter=verbose',
              commandActions: [
                {
                  type: 'unknown',
                  command: 'npm run test -- --coverage --runInBand --reporter=verbose',
                },
              ],
              cwd: primaryCwd,
              status: ExecStatus.Running,
              output: '',
              durationMs: null,
              exitCode: null,
            },
          },
          ...commandResultStateItems,
          ...requestUserInputStateItems,
          ...guardianReviewAttachmentStateItems,
          {
            type: ChatRenderItemType.GuardianReview,
            data: {
              id: 'guardian-standalone-1',
              status: 'denied',
              action: {
                type: 'networkAccess',
                target: 'https://example.invalid',
                host: 'example.invalid',
                port: 443,
              },
              rationale: '固定 Mock 用于展示独立自动审批结果。',
            },
          },
          {
            type: ChatRenderItemType.ImageGeneration,
            data: {
              id: '5',
              status: 'completed',
              revisedPrompt: 'A compact technical diagram of a Fibonacci sequence',
              output: { type: 'inline', result: '' },
              savedPath: MOCK_OUTSIDE_IMAGE_PATH,
            },
          },
          {
            type: ChatRenderItemType.ImageGeneration,
            data: {
              id: 'image-generation-running-1',
              status: 'inProgress',
              revisedPrompt: null,
              output: { type: 'inline', result: '' },
              savedPath: null,
            },
          },
          {
            type: ChatRenderItemType.ImageGeneration,
            data: {
              id: 'image-generation-failed-1',
              status: 'failed',
              revisedPrompt: '生成失败样例：用于观察错误状态的展示。',
              output: { type: 'inline', result: '' },
              savedPath: null,
            },
          },
          {
            type: ChatRenderItemType.ImageView,
            data: {
              id: 'image-view-1',
              path: MOCK_OUTSIDE_IMAGE_PATH,
            },
          },
          ...fixedAgentTree.parentActivities,
          {
            type: ChatRenderItemType.AgentMessage,
            data: {
              id: 'final-agent-1',
              isStreaming: false,
              phase: 'final_answer',
              turnCompletedAtMs: firstTurnStartedAtMs + firstTurnDurationMs,
              turnDurationMs: firstTurnDurationMs,
              content: `已完成 Fibonacci 实现、测试与相关文档更新。\n\n参考：[Python Tutorial](https://docs.python.org/3/tutorial/)、[Vite Guide](https://vite.dev/guide/)、[Example site](https://example.test/)。\n\n预览示例：[照片](./example-photo.jpg) · [示意图](./preview.svg) · [数据表](./preview.csv) · [说明文档](./preview.md) · [工作目录外的 PDF](${MOCK_OUTSIDE_PREVIEW_PATH})\n\n办公文档：[PDF](./preview.pdf) · [Word](./preview.docx) · [Word（100 页）](./preview-100-pages.docx) · [Excel](./preview.xlsx) · [PowerPoint](./preview.pptx)\n\nTransformer 用自注意力处理 Token。\n\n[Git Tutorial](${formatConversationDeepLink('old-thread')})`,
            },
          },
        ],
        primaryCwd,
        { type: 'root' },
        {
          type: 'paged',
          cursor: JSON.stringify({ turnId: 'mock-history-page-0', includeAnchor: false }),
        },
      ),
      'old-thread': createMockSession(
        'old-thread',
        'Git Tutorial',
        'Yesterday',
        [],
        '/data/data/com.openai.agent/files/agent_home',
        { type: 'root' },
        {
          type: 'paged',
          cursor: JSON.stringify({ turnId: 'mock-history-page-0', includeAnchor: false }),
        },
      ),
      [runningThreadId]: runningSession,
      [pendingThreadId]: {
        ...createMockSession(
          pendingThreadId,
          '等待确认操作',
          'Just now',
          [
            {
              type: ChatRenderItemType.UserMessage,
              data: {
                id: 'pending-user-1',
                content: '部署前请确认目标环境。',
                turnStartedAtMs: Date.now() - 15_000,
              },
            },
            {
              type: ChatRenderItemType.RequestUserInput,
              data: { ...pendingUserInput, state: { type: 'pending' } },
            },
          ],
          primaryCwd,
          { type: 'root' },
          { type: 'none' },
        ),
        pendingInteractions: [{ type: 'userInput', value: pendingUserInput }],
      },
      [completedThreadId]: {
        ...createMockSession(
          completedThreadId,
          '后台任务已完成',
          'Just now',
          [
            {
              type: ChatRenderItemType.UserMessage,
              data: {
                id: 'completed-user-1',
                content: '在后台跑完这个任务。',
                turnStartedAtMs: completedTurnStartedAtMs,
              },
            },
            {
              type: ChatRenderItemType.AgentMessage,
              data: {
                id: 'completed-agent-1',
                isStreaming: false,
                phase: 'final_answer',
                turnCompletedAtMs: completedTurnStartedAtMs + completedTurnDurationMs,
                turnDurationMs: completedTurnDurationMs,
                content: '后台任务已完成，结果已就绪。',
              },
            },
          ],
          primaryCwd,
          { type: 'root' },
          { type: 'none' },
        ),
        agentTurnRunning: true,
      },
      ...fixedAgentTree.sessions,
    },
  };

  const primarySession = state.sessions[primaryThreadId];
  primarySession.sessionItem.primaryEnvironmentId = 'local';
  const primaryTurn = primarySession?.turns.find((turn) =>
    turn.items.some((item) => item.id === 'final-agent-1'),
  );
  if (!primaryTurn) {
    throw new TypeError('固定 mock 缺少主会话消息轮次');
  }
  primaryTurn.status = 'interrupted';
  const finalMessageIndex = primaryTurn.items.findIndex((item) => item.id === 'final-agent-1');
  primaryTurn.items.splice(
    finalMessageIndex,
    0,
    {
      type: 'contextCompaction',
      id: 'status-context-compaction-1',
    },
    {
      type: 'clientToolCall',
      id: 'plugin-run-1',
      namespace: 'app_plugin',
      tool: 'run',
      arguments: {
        pluginId: 'mock.pet',
        packageId: '1.0.0',
        mode: 'run',
      },
      status: 'completed',
      contentItems: [
        {
          type: 'inputText',
          text: JSON.stringify({
            type: 'running',
            pluginId: 'mock.pet',
            packageId: '1.0.0',
            name: { en: 'Desktop pet', zh: '桌面宠物' },
          }),
        },
      ],
      success: true,
      durationMs: 1000,
    },
    {
      type: 'clientToolCall',
      id: MOCK_TOOL_EXAMPLES_ANCHOR,
      namespace: null,
      tool: 'bash',
      arguments: {
        command: 'pwd && ls -la',
        description: 'Show working directory and list files',
        workdir: '/sdcard/Folders/MyFolder',
      },
      status: 'completed',
      contentItems: [
        {
          type: 'inputText',
          text: '/sdcard/Folders/MyFolder\ntotal 24\ndrwxr-xr-x  6 user user 192 Aug 16 14:30 .\ndrwxr-xr-x  4 user user 128 Aug 16 14:20 ..\n-rw-r--r--  1 user user 482 Aug 16 14:28 fibonacci.py',
        },
      ],
      success: true,
      durationMs: 92,
    },
  );

  return state;
}
