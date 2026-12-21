import { ChatRenderItemType, PlanStepStatus } from '@ririv/agent-ui';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import { MockAction } from '../actions';
import {
  activeSession,
  appendRenderItem,
  type MockScenarioContext,
  type MockScenarioEntry,
} from '../scenarios/scenarioContext';
import type { BackgroundTask } from '@ririv/agent-ui';
import type { SessionStatePayload } from '../../../types';
import type { MockUiState } from '$lib/bridge/mock/state';
import { mockRpcRoutes, mockStringParam } from '../rpc';

const PROCESS_PREFIX = 'mock-live-terminal:';
const LONG_PROCESS_PREFIX = 'mock-long-terminal:';
const LONG_COMMAND = [
  'cargo test --workspace --all-targets --all-features --no-fail-fast',
  '--exclude experimental-runtime-provider --exclude android-preview-fixtures',
  '-- --nocapture --test-threads=1 --color=always',
  ...Array.from(
    { length: 8 },
    (_, index) => `--skip integration::workspace::oversized_terminal_output_scenario_${index + 1}`,
  ),
].join(' ');
const LONG_OUTPUT = Array.from(
  { length: 64 },
  (_, index) =>
    `test integration::workspace::background_terminal_scenario_${String(index + 1).padStart(2, '0')} ... ok\n`,
).join('');

const OUTPUT_STEPS = [
  { delay: 1_500, line: '   Compiling codex-mobile\n' },
  { delay: 3_500, line: '    Finished test profile\n     Running unit tests\n' },
  { delay: 6_000, line: 'test result: ok. 38 passed; 0 failed\n' },
];
const EXIT_DELAY = 9_000;

/** 启动时与调试按钮共用同一种长命令进程，按钮可直接停止预置进程。 */
export function createMockLongBackgroundTerminal(id: string): BackgroundTask {
  return { id: LONG_PROCESS_PREFIX + id, command: LONG_COMMAND, output: LONG_OUTPUT };
}

/** 短场景模拟进程退出，长场景保留到手动停止，便于慢慢查看。 */
export function toggleMockBackgroundTerminalActivity(
  ctx: MockScenarioContext,
  mode: 'live' | 'long',
) {
  const state = ctx.getState();
  const threadId = state.view.activeSessionId;
  if (!threadId) return;
  const session = state.sessions[threadId];
  if (!session) return;

  const updateTask = (id: string, update: (task: BackgroundTask) => BackgroundTask | null) => {
    const current = ctx.getState().sessions[threadId];
    // 已经停止的进程不能被迟到的输出重新加入列表。
    if (!current?.activeBackgroundTasks.some((task) => task.id === id)) return;
    ctx.updateSession(
      {
        activeBackgroundTasks: current.activeBackgroundTasks.flatMap((task) => {
          const next = task.id === id ? update(task) : task;
          return next ? [next] : [];
        }),
      },
      threadId,
    );
  };

  const prefix = mode === 'long' ? LONG_PROCESS_PREFIX : PROCESS_PREFIX;
  const running = session.activeBackgroundTasks.find((task) => task.id.startsWith(prefix));
  if (running) {
    updateTask(running.id, () => null);
    return;
  }

  const suffix = crypto.randomUUID();
  const task = mode === 'long'
    ? createMockLongBackgroundTerminal(suffix)
    : { id: PROCESS_PREFIX + suffix, command: 'cargo test -p codex-mobile', output: '' };
  const { id } = task;
  ctx.updateSession(
    {
      activeBackgroundTasks: [...session.activeBackgroundTasks, task],
    },
    threadId,
  );

  if (mode === 'long') return;
  let output = '';
  for (const { delay, line } of OUTPUT_STEPS) {
    output += line;
    const snapshot = output;
    setTimeout(() => {
      updateTask(id, (task) => ({ ...task, output: snapshot }));
    }, delay);
  }
  setTimeout(() => updateTask(id, () => null), EXIT_DELAY);
}

/** 宿主 RPC 与后台终端演示共用会话中的进程列表。 */
export class MockBackgroundTerminals {
  constructor(
    private readonly getState: () => MockUiState,
    private readonly updateSession: (patch: Partial<SessionStatePayload>, threadId: string) => void,
  ) {}

  async threadBackgroundTerminalsClean(threadId: string) {
    const session = this.getState().sessions[threadId];
    if (!session) return {};
    this.updateSession({ activeBackgroundTasks: [] }, threadId);
    return {};
  }

  async threadBackgroundTerminalsList(threadId: string) {
    const tasks = this.getState().sessions[threadId]?.activeBackgroundTasks ?? [];
    return {
      data: tasks.map((task) => ({
        itemId: task.itemId ?? task.id,
        processId: task.id,
        command: task.command,
        cwd: '/mock',
        osPid: null,
        cpuPercent: null,
        rssKb: null,
      })),
      nextCursor: null,
    };
  }

  async threadBackgroundTerminalsTerminate(threadId: string, processId: string) {
    const session = this.getState().sessions[threadId];
    if (!session?.activeBackgroundTasks.some((task) => task.id === processId)) {
      return { terminated: false };
    }
    this.updateSession(
      {
        activeBackgroundTasks: session.activeBackgroundTasks.filter(
          (task) => task.id !== processId,
        ),
      },
      threadId,
    );
    return { terminated: true };
  }

  readonly rpc = mockRpcRoutes([
    [
      'thread/backgroundTerminals/clean',
      async (params) => {
        return await this.threadBackgroundTerminalsClean(mockStringParam(params, 'threadId'));
      },
    ],
    [
      'thread/backgroundTerminals/list',
      async (params) => {
        return await this.threadBackgroundTerminalsList(mockStringParam(params, 'threadId'));
      },
    ],
    [
      'thread/backgroundTerminals/terminate',
      async (params) => {
        return await this.threadBackgroundTerminalsTerminate(
          mockStringParam(params, 'threadId'),
          mockStringParam(params, 'processId'),
        );
      },
    ],
  ]);
}

/** mock 用的后台终端命令与输出，让任务面板能展示真实形态的内容。 */
const MOCK_BACKGROUND_COMMANDS: { command: string; output: string }[] = [
  {
    command: 'npm run dev',
    output:
      'VITE v7.1.5  ready in 412 ms\n\n  \u001b[32m\u2192\u001b[0m  Local:   http://localhost:5173/\n  \u001b[32m\u2192\u001b[0m  Network: use --host to expose',
  },
  {
    command: 'cargo test -p codex-mobile',
    output:
      '   Compiling codex-mobile v0.1.0\n    Finished test profile in 12.44s\n     Running unittests src/lib.rs\n\ntest result: ok. 38 passed; 0 failed; 1 ignored',
  },
  {
    command: 'npm run test -- --watch',
    output:
      ' \u001b[32m\u2713\u001b[0m src/lib/markdown.test.ts (12)\n \u001b[32m\u2713\u001b[0m src/lib/stores/session.test.ts (7)\n\nWaiting for file changes...',
  },
  {
    command: 'cargo build --release',
    output:
      '   Compiling serde_json v1.0.128\n   Compiling tokio v1.40.0\n   Building [====>            ] 118/402',
  },
  {
    command: 'tsc --watch --preserveWatchOutput',
    output:
      '[16:02:11] Starting compilation in watch mode...\n[16:02:19] Found 0 errors. Watching for file changes.',
  },
];

/** 按序号取一条 mock 终端数据，超出后循环使用。 */
function mockBackgroundTask(id: string, index: number): BackgroundTask {
  const source = MOCK_BACKGROUND_COMMANDS[index % MOCK_BACKGROUND_COMMANDS.length];
  return { id, command: source.command, output: source.output };
}

function toggleBackgroundTasks(ctx: MockScenarioContext) {
  const current = activeSession(ctx);
  if (!current) return;
  const count = current.session.activeBackgroundTasks.length;
  let nextTasks: BackgroundTask[] = [];

  const nextCount = count === 0 ? 1 : count === 1 ? 2 : count === 2 ? 4 : 0;
  nextTasks = Array.from({ length: nextCount }, (_, index) =>
    mockBackgroundTask(`task-${index + 1}`, index),
  );

  console.log(
    `[MockBridge] toggling bg tasks. Current count: ${count} -> Next: ${nextTasks.length}`,
  );
  ctx.updateSession({ activeBackgroundTasks: nextTasks });
}

function showBackgroundTerminals(ctx: MockScenarioContext) {
  ctx.updateSession({
    activeBackgroundTasks: [
      mockBackgroundTask('terminal-test', 0),
      mockBackgroundTask('terminal-shell', 1),
    ],
  });
  sharedMessageStore.info('已显示后台终端 mock，可在 Background 区域点击 Clean');
}

/** 同时下发 Plan 与多个后台任务，用于观察任务胶囊轨道拥挤时的横滑与 +N 折叠效果。 */
function showTaskTrack(ctx: MockScenarioContext) {
  appendRenderItem(
    ctx,
    {
      type: ChatRenderItemType.PlanUpdate,
      data: {
        id: `plan-track-${Date.now()}`,
        explanation: '重构任务面板，把 Plan 与后台任务统一到同一排胶囊轨道。',
        steps: [
          { text: '梳理现有 Plan 展示位置', status: PlanStepStatus.Completed },
          { text: '抽取任务胶囊样式 token', status: PlanStepStatus.Completed },
          { text: '实现可横滑的任务胶囊轨道', status: PlanStepStatus.InProgress },
          { text: '补充多任务折叠与溢出逻辑', status: PlanStepStatus.Pending },
          { text: '回归移动端触控与滚动体验', status: PlanStepStatus.Pending },
        ],
      },
    },
    {
      activeBackgroundTasks: Array.from({ length: 5 }, (_, index) =>
        mockBackgroundTask(`track-${index + 1}`, index),
      ),
    },
  );
  sharedMessageStore.info('已下发 Plan + 5 个后台任务，可查看胶囊轨道的折叠与横滑');
}

export const backgroundTerminalActivity = [
  [
    MockAction.ToggleBackgroundTask,
    (ctx, _active) => {
      toggleBackgroundTasks(ctx);
    },
  ],
  [
    MockAction.ToggleBackgroundTerminalActivity,
    (ctx, _active, payload) => {
      toggleMockBackgroundTerminalActivity(ctx, payload === 'long' ? 'long' : 'live');
    },
  ],
  [
    MockAction.ShowBackgroundTerminals,
    (ctx, _active) => {
      showBackgroundTerminals(ctx);
    },
  ],
  [
    MockAction.ShowTaskTrack,
    (ctx, _active) => {
      showTaskTrack(ctx);
    },
  ],
] satisfies readonly MockScenarioEntry[];
