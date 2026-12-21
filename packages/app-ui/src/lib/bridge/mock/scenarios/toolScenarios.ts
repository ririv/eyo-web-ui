import { ExecStatus, ChatRenderItemType } from '@ririv/agent-ui';
import * as m from '$lib/paraglide/messages.js';
import { MockAction } from '../actions';
import { showStreamingFilePatch } from './filePatch';
import {
  activeSession,
  appendRenderItem,
  type MockScenarioContext,
  type MockScenarioEntry,
} from './scenarioContext';

function streamExec(ctx: MockScenarioContext, long = false) {
  const threadId = activeSession(ctx)?.activeId;
  if (!threadId) return;
  const isActive = () => activeSession(ctx)?.activeId === threadId;
  const execId = Date.now().toString();
  const command = long
    ? `npm run test -- --coverage --runInBand --reporter=verbose ${Array.from(
        { length: 18 },
        (_, index) =>
          `--include=packages/example-${index + 1}/tests/very-long-regression-suite-name.test.ts`,
      ).join(' ')}`
    : 'npm install';
  if (long) {
    appendRenderItem(ctx, {
      type: ChatRenderItemType.UserMessage,
      data: {
        id: `before-${execId}`,
        content: m.mock_long_command_output(),
        turnStartedAtMs: Number(execId),
      },
    });
  }
  appendRenderItem(
    ctx,
    {
      type: ChatRenderItemType.Exec,
      data: {
        id: execId,
        command,
        guardianReview: {
          id: `guardian-${execId}`,
          status: 'inProgress',
          action: {
            type: 'command',
            command,
            cwd: '/sdcard/Folders/MyFolder',
          },
          rationale: null,
        },
        status: ExecStatus.Running,
        output: long ? 'Running tests...\n' : 'Installing dependencies...\n',
        exitCode: null,
        durationMs: null,
      },
    },
    { agentTurnRunning: true },
  );

  window.setTimeout(() => {
    if (!isActive()) return;
    ctx.updateRenderItem(execId, (item) => {
      if (item.type === ChatRenderItemType.Exec && item.data.guardianReview) {
        item.data.guardianReview = {
          ...item.data.guardianReview,
          status: 'approved',
          rationale: 'Mock auto review approved this command.',
        };
      }
      return item;
    });
  }, 700);

  if (long) {
    const lines = Array.from(
      { length: 100 },
      (_, index) =>
        `PASS  packages/example/tests/regression-${String(index + 1).padStart(3, '0')}.test.ts\n`,
    );
    // 先逐行输出，留时间观察高度过渡，再一次越过滚动上限。
    const chunks = [lines[0], lines[1], lines[2], lines.slice(3).join(''), '100 tests passed.\n'];
    chunks.forEach((chunk, index) => {
      window.setTimeout(
        () => {
          if (!isActive()) return;
          ctx.updateRenderItem(execId, (item) => {
            if (item.type === ChatRenderItemType.Exec) item.data.output += chunk;
            return item;
          });
        },
        1800 + index * 850,
      );
    });
  }

  window.setTimeout(
    () => {
      if (!isActive()) return;
      ctx.updateRenderItem(execId, (item) => {
        if (item.type === ChatRenderItemType.Exec) {
          if (!long) item.data.output += 'added 150 packages in 5s\n';
          item.data.status = ExecStatus.Success;
          item.data.exitCode = 0;
          item.data.durationMs = 5200;
        }
        return item;
      });
      if (long) {
        appendRenderItem(
          ctx,
          {
            type: ChatRenderItemType.AgentMessage,
            data: {
              id: `after-${execId}`,
              content: m.mock_long_command_done(),
              isStreaming: false,
              phase: 'final_answer',
            },
          },
          { agentTurnRunning: false, currentTurnId: null },
        );
      } else {
        ctx.updateSession({ agentTurnRunning: false, currentTurnId: null });
      }
    },
    long ? 6100 : 2000,
  );
}

function failedExec(ctx: MockScenarioContext) {
  const execId = Date.now().toString();
  appendRenderItem(
    ctx,
    {
      type: ChatRenderItemType.Exec,
      data: {
        id: execId,
        command: 'cat non_existent_file.txt',
        status: ExecStatus.Running,
        output: '',
        exitCode: null,
        durationMs: null,
      },
    },
    { agentTurnRunning: true },
  );

  window.setTimeout(() => {
    ctx.updateRenderItem(execId, (item) => {
      if (item.type === ChatRenderItemType.Exec) {
        item.data.output = 'cat: non_existent_file.txt: No such file or directory';
        item.data.status = ExecStatus.Failed;
        item.data.exitCode = 1;
        item.data.durationMs = 150;
      }
      return item;
    });
    ctx.updateSession({ agentTurnRunning: false, currentTurnId: null });
  }, 1000);
}

function showMcpToolCall(ctx: MockScenarioContext) {
  const callId = `mcp-${Date.now()}`;
  appendRenderItem(ctx, {
    type: ChatRenderItemType.McpToolCall,
    data: {
      id: callId,
      server: 'filesystem',
      environmentId: null,
      tool: 'read_file',
      arguments: { path: '/workspace/README.md' },
      state: { type: 'running', progressMessage: '正在读取文件' },
    },
  });

  for (const [index, progressMessage] of [m.mock_mcp_tool_parsing(), m.mock_mcp_tool_summarizing()].entries()) {
    window.setTimeout(() => {
      ctx.updateRenderItem(callId, (item) => item.type === ChatRenderItemType.McpToolCall
        ? { ...item, data: { ...item.data, state: { type: 'running', progressMessage } } }
        : item);
    }, (index + 1) * 900);
  }

  window.setTimeout(() => {
    ctx.updateRenderItem(callId, (item) => {
      if (item.type === ChatRenderItemType.McpToolCall) {
        item.data.state = {
          type: 'completed',
          result: {
            content: [{ type: 'text', text: '读取 /workspace/README.md' }],
            structuredContent: null,
          },
          durationMs: 2700,
        };
      }
      return item;
    });
  }, 2700);
}

function showFileChangeShort(ctx: MockScenarioContext) {
  const id = `file-change-short-${Date.now()}`;
  appendRenderItem(ctx, {
    type: ChatRenderItemType.FileChange,
    data: {
      id,
      status: ExecStatus.Success,
      fileCount: 2,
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
      ],
      guardianReview: null,
      output: '',
    },
  });
}

function showFileChangeOverflow(ctx: MockScenarioContext) {
  const id = `file-change-overflow-${Date.now()}`;
  appendRenderItem(ctx, {
    type: ChatRenderItemType.FileChange,
    data: {
      id,
      status: ExecStatus.Success,
      fileCount: 4,
      changes: [
        {
          path: '/workspace/src/features/timeline/rendering/very_long_file_change_title_overflow_fixture.ts',
          kind: { type: 'update' },
          diff: [
            '@@ -12,7 +12,7 @@',
            "-export const title = 'old timeline title';",
            "+export const title = 'new timeline title';",
          ].join('\n'),
        },
        {
          path: '/workspace/src/features/timeline/rendering/new_file_change_title_measurement_fixture.ts',
          kind: { type: 'add' },
          diff: ['export function measureTitleWidth() {', '  return true;', '}'].join('\n'),
        },
        {
          path: '/workspace/src/features/timeline/rendering/obsolete_file_change_title_fallback_fixture.ts',
          kind: { type: 'delete' },
          diff: ['export const obsoleteFallback = true;'].join('\n'),
        },
        {
          path: '/workspace/src/features/timeline/rendering/another_long_named_file_change_summary_fixture.svelte',
          kind: { type: 'update' },
          diff: ['@@ -3,7 +3,7 @@', '-<span>old</span>', '+<span>new</span>'].join('\n'),
        },
      ],
      guardianReview: null,
      output: '',
    },
  });
}

function showClientToolCall(ctx: MockScenarioContext) {
  const callId = `client-tool-${Date.now()}`;
  appendRenderItem(ctx, {
    type: ChatRenderItemType.ClientToolCall,
    data: {
      id: callId,
      namespace: 'app_plugin',
      tool: 'inspect_api',
      status: ExecStatus.Running,
      presentation: {
        type: 'generic',
        arguments: {},
      },
      output: null,
      imageUrls: [],
      durationMs: null,
    },
  });

  window.setTimeout(() => {
    ctx.updateRenderItem(callId, (item) => {
      if (item.type === ChatRenderItemType.ClientToolCall) {
        item.data.status = ExecStatus.Success;
        item.data.output = JSON.stringify({ scope: 'Plugins extend the application, not individual messages.' });
        item.data.durationMs = 1200;
      }
      return item;
    });
  }, 1200);
}

export const toolScenarios = [
  [
    MockAction.StreamExec,
    (ctx, _active, payload) => {
      streamExec(ctx, payload === 'long');
    },
  ],
  [
    MockAction.FailedExec,
    (ctx, _active) => {
      failedExec(ctx);
    },
  ],
  [
    MockAction.FileChangeShort,
    (ctx, _active) => {
      showFileChangeShort(ctx);
    },
  ],
  [
    MockAction.FileChangeOverflow,
    (ctx, _active) => {
      showFileChangeOverflow(ctx);
    },
  ],
  [
    MockAction.StreamFilePatch,
    (ctx, _active) => {
      showStreamingFilePatch(ctx);
    },
  ],
  [
    MockAction.McpToolCall,
    (ctx, _active, payload) => {
      if (payload === 'longError') {
        appendRenderItem(ctx, {
          type: ChatRenderItemType.McpToolCall,
          data: {
            id: `long-error-${Date.now()}`,
            server: 'filesystem',
            environmentId: null,
            tool: 'read_file',
            arguments: { path: '/workspace/README.md' },
            state: {
              type: 'failed',
              result: null,
              durationMs: 200,
              errorMessage:
                '无法读取目标文件：连接已中断，请检查远端服务是否仍然可用。request_id=abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz0123456789',
            },
          },
        });
        return;
      }
      showMcpToolCall(ctx);
    },
  ],
  [
    MockAction.ClientToolCall,
    (ctx, _active) => {
      showClientToolCall(ctx);
    },
  ],
  [
    MockAction.Output,
    (ctx, _active) => {
      appendRenderItem(ctx, {
        type: ChatRenderItemType.Exec,
        data: {
          id: Date.now().toString(),
          command: 'echo "Hello World"',
          status: ExecStatus.Success,
          output: 'Hello World\n',
          exitCode: 0,
          durationMs: 10,
        },
      });
    },
  ],
] satisfies readonly MockScenarioEntry[];
