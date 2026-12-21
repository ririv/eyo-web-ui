import {
  ApprovalKind,
  ChatRenderItemType,
  ExecStatus,
  PlanStepStatus,
  type BackgroundTask,
  type ChatRenderItem,
  type PendingApproval,
  type PlanUpdate,
  type QueuedTurn,
  type TrackSubagents,
} from '../src/index';

/*
 * 演示用的静态会话数据。真实宿主由后端适配层把协议数据转换成同样的结构，
 * 这里直接手写，便于在不连接任何后端的情况下检查组件外观。
 */

const startedAt = Date.now() - 95_000;

export const DEMO_PLAN: PlanUpdate = {
  id: 'plan-1',
  explanation: 'Refactor the parser and cover it with tests.',
  steps: [
    { text: 'Read the current parser implementation', status: PlanStepStatus.Completed },
    { text: 'Extract the tokenizer into its own module', status: PlanStepStatus.InProgress },
    { text: 'Add regression tests', status: PlanStepStatus.Pending },
  ],
};

const demoItems: ChatRenderItem[] = [
  {
    type: ChatRenderItemType.UserMessage,
    data: {
      id: 'user-1',
      content: 'Split the tokenizer out of `parser.ts` and add tests for it.',
      turnStartedAtMs: startedAt,
    },
  },
  {
    type: ChatRenderItemType.Reasoning,
    data: {
      id: 'reasoning-1',
      summary: ['Locate the tokenizer inside the parser'],
      content:
        'The tokenizer is interleaved with the parser state machine. I should read the file first, then move the scanning functions.',
      isStreaming: false,
    },
  },
  { type: ChatRenderItemType.PlanUpdate, data: DEMO_PLAN },
  {
    type: ChatRenderItemType.Exec,
    data: {
      id: 'exec-1',
      command: 'cat src/parser.ts',
      commandActions: [
        { type: 'read', command: 'cat src/parser.ts', name: 'parser.ts', path: 'src/parser.ts' },
      ],
      status: ExecStatus.Success,
      output: 'export function parse(input: string) {\n  // ...\n}\n',
      durationMs: 42,
      exitCode: 0,
    },
  },
  {
    type: ChatRenderItemType.Exec,
    data: {
      id: 'exec-2',
      command: 'npm test -- tokenizer',
      status: ExecStatus.Failed,
      output: 'FAIL src/tokenizer.test.ts\n  ✕ splits identifiers (3 ms)\n',
      durationMs: 2_310,
      exitCode: 1,
    },
  },
  {
    type: ChatRenderItemType.FileChange,
    data: {
      id: 'patch-1',
      status: ExecStatus.Success,
      fileCount: 2,
      output: '',
      changes: [
        {
          path: 'src/tokenizer.ts',
          kind: { type: 'add' },
          diff: '@@ -0,0 +1,3 @@\n+export function tokenize(input: string) {\n+  return input.split(/\\s+/);\n+}\n',
        },
        {
          path: 'src/parser.ts',
          kind: { type: 'update' },
          diff: "@@ -1,3 +1,4 @@\n+import { tokenize } from './tokenizer';\n export function parse(input: string) {\n-  const tokens = input.split(/\\s+/);\n+  const tokens = tokenize(input);\n }\n",
        },
      ],
    },
  },
  {
    type: ChatRenderItemType.McpToolCall,
    data: {
      id: 'mcp-1',
      server: 'docs',
      environmentId: null,
      tool: 'search',
      arguments: { query: 'tokenizer best practices' },
      state: {
        type: 'completed',
        result: { content: [{ type: 'text', text: '3 results' }], structuredContent: null },
        durationMs: 640,
      },
    },
  },
  {
    type: ChatRenderItemType.WebSearch,
    data: { id: 'search-1', actionType: 'search', detail: 'unicode identifier rules', results: [] },
  },
  {
    type: ChatRenderItemType.AgentMessage,
    data: {
      id: 'agent-1',
      phase: 'final_answer',
      isStreaming: false,
      turnCompletedAtMs: startedAt + 95_000,
      turnDurationMs: 95_000,
      content: [
        'The tokenizer now lives in `src/tokenizer.ts`.',
        '',
        '| File | Change |',
        '| --- | --- |',
        '| `src/tokenizer.ts` | added |',
        '| `src/parser.ts` | uses `tokenize` |',
        '',
        'Complexity stays linear: $O(n)$ for an input of length $n$.',
        '',
        '```ts',
        "import { tokenize } from './tokenizer';",
        "tokenize('a b c'); // ['a', 'b', 'c']",
        '```',
      ].join('\n'),
    },
  },
];

export const DEMO_SUBAGENTS: TrackSubagents = {
  root: { threadId: 'thread-main', label: 'Main' },
  currentThreadId: 'thread-main',
  nodes: [
    {
      threadId: 'thread-tests',
      label: 'Test writer',
      status: 'running',
      startedAtMs: Date.now() - 20_000,
      children: [],
    },
    {
      threadId: 'thread-review',
      label: 'Reviewer',
      status: 'completed',
      startedAtMs: Date.now() - 60_000,
      children: [],
    },
  ],
};

export const DEMO_BACKGROUND_TASKS: BackgroundTask[] = [
  { id: 'bg-1', command: 'npm run dev', output: 'VITE ready in 312 ms\n' },
];

export const DEMO_ITEMS = demoItems.map((item) => ({ ...item, turnId: 'demo-turn' }));

export const DEMO_QUEUED_TURNS: QueuedTurn[] = [
  { id: 'queued-1', text: 'Also update the README.' },
];

export const DEMO_APPROVAL: PendingApproval = {
  environment: { type: 'unreported' },
  id: 'approval-1',
  kind: ApprovalKind.Exec,
  command: 'rm -rf dist && npm run build',
  cwd: '~/project',
  reason: 'Rebuild after moving the tokenizer.',
};
