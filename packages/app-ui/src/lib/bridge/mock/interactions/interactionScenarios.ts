import { enqueueInteraction } from '$lib/interactions';
import { ApprovalKind, ExecStatus, ChatRenderItemType } from '@ririv/agent-ui';
import { RuntimeRenderEventType, type SessionStatePayload } from '$lib/types';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import * as m from '$lib/paraglide/messages.js';
import { MockAction } from '../actions';
import { mockPatchFromRenderItems } from '../fixtures';
import {
  buildFileChangeApproval,
  buildPermissionsApproval,
} from '$lib/appServer/runtime/server-requests';
import { createMockPermissionsApprovalParams } from './interactions';
import {
  activeSession,
  mockScenarioCases,
  type MockScenarioEntry,
} from '../scenarios/scenarioContext';

export const interactionScenarios = [
  [
    MockAction.ApprovalQueue,
    (ctx, _active) => {
      {
        const current = activeSession(ctx);
        if (!current) return;
        const requests = [
          { environment: { type: 'identified', environmentId: 'local' }, command: 'pwd' },
          {
            environment: { type: 'unreported' },
            command: 'ls -la ./docs\nls -la ./examples\nls -la ./tests',
          },
          {
            environment: { type: 'identified', environmentId: 'mock:unregistered' },
            command: 'git status --short',
          },
        ] as const;
        let queue = current.session.pendingInteractions;
        for (const { environment, command } of requests) {
          queue = enqueueInteraction(queue, {
            type: 'approval',
            value: {
              id: crypto.randomUUID(),
              kind: ApprovalKind.Exec,
              command,
              environment,
              reason: m.mock_approval_queue_reason(),
              options: [
                { id: 'accept', label: m.mock_approval_queue_allow(), intent: 'approve' },
                { id: 'decline', label: m.approval_deny(), intent: 'deny' },
              ],
            },
          });
        }
        ctx.updateSession({ agentTurnRunning: true, pendingInteractions: queue });
        return;
      }
    },
  ],
  ...mockScenarioCases(
    [MockAction.AdditionalPermissionsApproval, MockAction.MixedAdditionalPermissionsApproval],
    (ctx, _active, _payload, action) => {
      {
        const current = activeSession(ctx);
        if (!current) return;
        const params = createMockPermissionsApprovalParams(
          current.activeId,
          action === MockAction.MixedAdditionalPermissionsApproval ? 'mixed' : 'network',
        );
        ctx.updateSession({
          agentTurnRunning: true,
          pendingInteractions: enqueueInteraction(current.session.pendingInteractions, {
            type: 'approval',
            value: buildPermissionsApproval(params).pending,
          }),
        });
        return;
      }
    },
  ),
  [
    MockAction.NetworkApproval,
    (ctx, _active) => {
      {
        const current = activeSession(ctx);
        if (!current) return;
        ctx.updateSession({
          agentTurnRunning: true,
          pendingInteractions: enqueueInteraction(current.session.pendingInteractions, {
            type: 'approval',
            value: {
              id: crypto.randomUUID(),
              kind: ApprovalKind.Exec,
              environment: { type: 'identified', environmentId: 'local' },
              title: m.mock_network_approval(),
              command: 'curl https://example.com',
              networkHost: 'example.com',
              reason: m.mock_network_approval_reason(),
              options: [
                { id: 'accept', label: m.mock_network_allow_once(), intent: 'approve' },
                {
                  id: 'network:deny:example.com',
                  label: m.mock_network_block_host(),
                  intent: 'deny',
                },
                { id: 'decline', label: m.approval_deny(), intent: 'deny' },
              ],
            },
          }),
        });
        return;
      }
    },
  ],
  [
    MockAction.FileChangeApproval,
    (ctx, _active) => {
      {
        const current = activeSession(ctx);
        if (!current) return;
        const turnId = crypto.randomUUID();
        const itemId = crypto.randomUUID();
        const approval = buildFileChangeApproval({
          threadId: current.activeId,
          turnId,
          itemId,
          startedAtMs: Date.now(),
        });
        const turn = mockPatchFromRenderItems([
          {
            type: ChatRenderItemType.FileChange,
            data: {
              id: itemId,
              status: ExecStatus.Running,
              fileCount: 3,
              output: '',
              changes: [
                { path: 'docs/usage.md', kind: { type: 'add' }, diff: '+Usage example' },
                { path: 'src/settings.ts', kind: { type: 'update' }, diff: '-old\n+new' },
                { path: 'docs/legacy.md', kind: { type: 'delete' }, diff: '-Legacy example' },
              ],
            },
          },
        ]).turns[0]!;
        ctx.updateSession({
          turns: [...current.session.turns, { ...turn, id: turnId }],
          pendingInteractions: [
            { type: 'approval', value: approval.pending },
            ...current.session.pendingInteractions,
          ],
        });
        return;
      }
    },
  ],
  [
    MockAction.PendingApproval,
    (ctx, _active) => {
      {
        const displayCommand = [
          'set -eu',
          'mkdir -p .approval-extreme-case/cache/dependencies',
          'chmod +x node_modules/@openai/codex-linux-arm64/vendor/aarch64-unknown-linux-musl/bin/codex node_modules/@openai/codex-linux-arm64/vendor/aarch64-unknown-linux-musl/codex-resources/bwrap node_modules/@openai/codex-linux-arm64/vendor/aarch64-unknown-linux-musl/codex-resources/path/rg',
          'node scripts/verify-runtime.mjs --platform android --architecture arm64 --workspace .approval-extreme-case/workspace-with-an-intentionally-long-name',
          'npm install --prefix .approval-extreme-case/packages @openai/codex@latest --no-save --no-package-lock',
          'cat scripts/verify-runtime.mjs',
          'rg -n "codex-resources" node_modules/@openai',
          'find .approval-extreme-case -maxdepth 8 -type f -print | sort',
          'sh -c \'printf "approval extreme case completed\\n"\'',
        ].join(' && \\\n  ');
        const command = "/bin/sh -c '" + displayCommand.replaceAll("'", "'\\''") + "'";

        ctx.updateSession({
          pendingInteractions: enqueueInteraction(activeSession(ctx)!.session.pendingInteractions, {
            type: 'approval',
            value: {
              id: crypto.randomUUID(),
              title: '需要审批',
              command,
              displayCommand,
              kind: ApprovalKind.Exec,
              environment: { type: 'identified', environmentId: 'local' },
              reason:
                '该操作会下载并安装多个依赖、修改一组二进制文件的执行权限，并递归读取较深目录中的文件。这里故意使用超长说明，以持续验证窄屏设备、系统字体放大以及未来新增审批信息时，标题和原因仍然可访问。',
              cwd: '/data/user/0/com.ririv.infinity/files/workspace/projects/approval-extreme-case/a-very-deep-directory/with-a-very-long-project-name',
              commandActions: [
                {
                  type: 'unknown',
                  command: 'mkdir -p .approval-extreme-case/cache/dependencies',
                },
                {
                  type: 'unknown',
                  command:
                    'node scripts/verify-runtime.mjs --platform android --architecture arm64 --workspace .approval-extreme-case/workspace-with-an-intentionally-long-name',
                },
                {
                  type: 'listFiles',
                  command: 'find .approval-extreme-case -maxdepth 8 -type f -print',
                  path: '.approval-extreme-case',
                },
                {
                  type: 'read',
                  command: 'cat scripts/verify-runtime.mjs',
                  name: 'verify-runtime.mjs',
                  path: 'scripts/verify-runtime.mjs',
                },
                {
                  type: 'search',
                  command: 'rg -n "codex-resources" node_modules/@openai',
                  query: 'codex-resources',
                  path: 'node_modules/@openai',
                },
              ],
              options: [
                { id: 'accept', label: '允许执行', intent: 'approve' },
                {
                  id: 'acceptWithExecpolicyAmendment',
                  label: '允许并记住命令前缀',
                  code: 'chmod +x node_modules/@openai/codex-linux-arm64/vendor/aarch64-unknown-linux-musl/bin/codex node_modules/@openai/codex-linux-arm64/vendor/aarch64-unknown-linux-musl/codex-resources/bwrap',
                  intent: 'approve',
                },
                { id: 'decline', label: '拒绝并说明', intent: 'deny' },
              ],
            },
          }),
        });
        return;
      }
    },
  ],
  [
    MockAction.ResolveCurrentInteraction,
    (ctx, _active) => {
      {
        const session = activeSession(ctx)?.session;
        if (!session) return;
        const request = session.pendingInteractions[0];
        if (!request) {
          sharedMessageStore.info(m.mock_no_pending_request());
          return;
        }
        ctx.updateSession({
          pendingInteractions: session.pendingInteractions.slice(1),
          runtimeRenderEvents: session.runtimeRenderEvents.map((event) =>
            request.type === 'userInput' &&
            event.type === RuntimeRenderEventType.RequestUserInput &&
            event.data.id === request.value.id &&
            event.data.state.type === 'pending'
              ? {
                  ...event,
                  data: { ...event.data, state: { type: 'resolved' as const } },
                }
              : event,
          ),
        });
        return;
      }
    },
  ],
  ...mockScenarioCases(
    [MockAction.UserInput, MockAction.ShortUserInput],
    (ctx, { session }, payload, action) => {
      {
        const previewFirst =
          typeof payload === 'object' &&
          payload !== null &&
          'placement' in payload &&
          payload.placement === 'next';
        const short = action === MockAction.ShortUserInput;
        const pendingUserInput = {
          id: crypto.randomUUID(),
          questions: short ? [{
            id: 'theme',
            header: m.settings_theme_label(),
            question: m.mock_short_question_text(),
            options: [
              { label: m.settings_theme_light(), description: '' },
              { label: m.settings_theme_dark(), description: '' },
            ],
          }] : [
            {
              id: 'q1',
              header: '项目',
              question: '这个插件叫什么名字？',
            },
            {
              id: 'q2',
              header: '展示位置',
              question: '你希望把插件显示在界面的哪个位置？',
              isOther: true,
              options: [
                { label: '侧栏', description: '和会话列表并排，随时可见' },
                { label: '输入框上方', description: '只在需要时出现' },
                { label: '设置页', description: '' },
              ],
            },
            {
              id: 'q3',
              header: '访问令牌',
              question: '请输入插件使用的访问令牌',
              isSecret: true,
            },
          ],
        };
        const runningTurn = session.turns.find(
          (turn) => turn.id === session.currentTurnId && turn.status === 'inProgress',
        );
        const turnId = runningTurn?.id ?? `input-preview-${pendingUserInput.id}`;
        // 没有运行中轮次时开启一轮独立预览，不把新问题挂回已经结束的回复。
        const turns = runningTurn
          ? session.turns
          : [
              ...session.turns,
              {
                ...mockPatchFromRenderItems([
                  {
                    type: ChatRenderItemType.UserMessage,
                    data: {
                      id: `input-preview-user-${pendingUserInput.id}`,
                      content: short ? m.mock_short_question_prompt() : '先问我几个问题，确认插件的需求。',
                    },
                  },
                ]).turns[0],
                id: turnId,
              },
            ];
        const interaction = { type: 'userInput' as const, value: pendingUserInput };
        ctx.updateSession({
          turns,
          pendingInteractions: previewFirst
            ? [interaction, ...session.pendingInteractions]
            : enqueueInteraction(session.pendingInteractions, interaction),
          runtimeRenderEvents: [
            ...session.runtimeRenderEvents,
            {
              type: RuntimeRenderEventType.RequestUserInput,
              data: { ...pendingUserInput, state: { type: 'pending' } },
              placement: { type: 'beforeFinalReply', turnId },
            },
          ],
        });
        return;
      }
    },
  ),
  [
    MockAction.Elicitation,
    (ctx, _active, payload) => {
      {
        const current = activeSession(ctx);
        if (!current) return;
        const previewFirst =
          typeof payload === 'object' &&
          payload !== null &&
          'placement' in payload &&
          payload.placement === 'next';
        const interaction = {
          type: 'elicitation',
          value: {
            requestId: crypto.randomUUID(),
            mode: 'form',
            schema: {
              type: 'object',
              properties: {
                filename: { type: 'string', title: m.mock_mcp_form_filename() },
                format: {
                  type: 'string',
                  title: m.mock_mcp_form_format(),
                  enum: ['Markdown', 'PDF'],
                },
                copies: { type: 'integer', title: m.mock_mcp_form_copies() },
              },
              required: ['filename', 'format', 'copies'],
            },
            serverName: 'Demo Docs',
            message: m.mock_mcp_form_message(),
          },
        } satisfies SessionStatePayload['pendingInteractions'][number];
        const queue = current.session.pendingInteractions;
        ctx.updateSession(
          {
            pendingInteractions: previewFirst
              ? [interaction, ...queue]
              : enqueueInteraction(queue, interaction),
          },
          current.activeId,
        );
        return;
      }
    },
  ],
] satisfies readonly MockScenarioEntry[];
