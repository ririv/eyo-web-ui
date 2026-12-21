import { ChatRenderItemType, ExecStatus, type ChatRenderItem } from '@ririv/agent-ui';

export const requestUserInputStateItems: ChatRenderItem[] = [
  {
    type: ChatRenderItemType.RequestUserInput,
    data: {
      id: 'request-user-input-pending-1',
      questions: [
        {
          id: 'pending-layout',
          header: '布局方式',
          question: '你希望结果使用哪种布局？',
          options: [
            { label: '紧凑布局', description: '减少垂直空间占用。' },
            { label: '宽松布局', description: '增强内容之间的区分。' },
          ],
        },
        {
          id: 'pending-theme',
          header: '主题偏好',
          question: '演示默认使用哪种主题？',
          options: [
            { label: '跟随系统', description: '自动匹配系统外观。' },
            { label: '浅色主题', description: '始终使用浅色外观。' },
          ],
        },
      ],
      state: { type: 'pending' },
    },
  },
  {
    type: ChatRenderItemType.RequestUserInput,
    data: {
      id: 'request-user-input-answered-1',
      questions: [
        {
          id: 'project-name',
          header: '项目名称',
          question: '这个插件叫什么名字？',
          options: [
            { label: 'Fibonacci 助手', description: '突出当前示例的用途。' },
            { label: '序列工具', description: '使用更通用的名称。' },
          ],
        },
        {
          id: 'display-position',
          header: '展示位置',
          question: '你希望把插件显示在界面的哪个位置？',
          options: [
            { label: '会话正文', description: '跟随当前会话内容展示。' },
            { label: '右侧面板', description: '作为独立辅助面板展示。' },
          ],
        },
      ],
      state: {
        type: 'answered',
        answers: {
          'project-name': ['Fibonacci 助手'],
          'display-position': ['会话正文'],
        },
      },
    },
  },
  {
    type: ChatRenderItemType.RequestUserInput,
    data: {
      id: 'request-user-input-cancelled-1',
      questions: [
        {
          id: 'cancelled-deploy-target',
          header: '部署目标',
          question: '你希望将演示部署到哪个环境？',
          options: [
            { label: '本地环境', description: '仅在当前设备运行。' },
            { label: '测试环境', description: '发布到共享测试环境。' },
          ],
        },
      ],
      state: { type: 'cancelled' },
    },
  },
];

export const commandResultStateItems: ChatRenderItem[] = [
  {
    type: ChatRenderItemType.Exec,
    data: {
      id: 'failed-command-result-1',
      command: 'npm run build',
      commandActions: [{ type: 'unknown', command: 'npm run build' }],
      cwd: '/sdcard/Folders/MyFolder',
      status: ExecStatus.Failed,
      output: 'Build failed: unresolved import in src/main.ts\n',
      durationMs: 2_400,
      exitCode: 1,
    },
  },
];

export const guardianReviewAttachmentStateItems: ChatRenderItem[] = [
  {
    type: ChatRenderItemType.Exec,
    data: {
      id: 'guardian-in-progress-exec-1',
      command: 'npm run lint',
      commandActions: [{ type: 'unknown', command: 'npm run lint' }],
      guardianReview: {
        id: 'guardian-in-progress-1',
        status: 'inProgress',
        action: {
          type: 'command',
          command: 'npm run lint',
          cwd: '/sdcard/Folders/MyFolder',
        },
        rationale: '固定 Mock 用于展示进行中的附着自动审批。',
      },
      cwd: '/sdcard/Folders/MyFolder',
      status: ExecStatus.Running,
      output: '',
      durationMs: null,
      exitCode: null,
    },
  },
  {
    type: ChatRenderItemType.Exec,
    data: {
      id: 'guardian-approved-exec-1',
      command: 'npm run test',
      commandActions: [{ type: 'unknown', command: 'npm run test' }],
      guardianReview: {
        id: 'guardian-approved-1',
        status: 'approved',
        action: {
          type: 'command',
          command: 'npm run test',
          cwd: '/sdcard/Folders/MyFolder',
        },
        rationale: '固定 Mock 用于展示已允许的附着自动审批。',
      },
      cwd: '/sdcard/Folders/MyFolder',
      status: ExecStatus.Success,
      output: 'Tests passed.\n',
      durationMs: 1_400,
      exitCode: 0,
    },
  },
  {
    type: ChatRenderItemType.Exec,
    data: {
      id: 'guardian-denied-exec-1',
      command: 'git push origin main',
      commandActions: [{ type: 'unknown', command: 'git push origin main' }],
      guardianReview: {
        id: 'guardian-denied-1',
        status: 'denied',
        action: {
          type: 'command',
          command: 'git push origin main',
          cwd: '/sdcard/Folders/MyFolder',
        },
        rationale: '固定 Mock 用于展示已拒绝的附着自动审批。',
      },
      cwd: '/sdcard/Folders/MyFolder',
      status: ExecStatus.Failed,
      output: '',
      durationMs: null,
      exitCode: null,
    },
  },
  {
    type: ChatRenderItemType.McpToolCall,
    data: {
      id: 'guardian-timeout-mcp-1',
      server: 'deploy',
      environmentId: null,
      tool: 'release',
      arguments: { environment: 'staging' },
      state: {
        type: 'failed',
        result: { content: [], structuredContent: null },
        errorMessage: '自动审批超时，工具未执行。',
        durationMs: null,
      },
      guardianReview: {
        id: 'guardian-timeout-1',
        status: 'timedOut',
        action: {
          type: 'mcpToolCall',
          server: 'deploy',
          toolName: 'release',
        },
        rationale: '固定 Mock 用于展示已超时的附着自动审批。',
      },
    },
  },
  {
    type: ChatRenderItemType.FileChange,
    data: {
      id: 'guardian-aborted-patch-1',
      status: ExecStatus.Failed,
      fileCount: 0,
      changes: [],
      guardianReview: {
        id: 'guardian-aborted-1',
        status: 'aborted',
        action: {
          type: 'applyPatch',
          cwd: '/sdcard/Folders/MyFolder',
          files: ['/sdcard/Folders/MyFolder/README.md'],
        },
        rationale: '固定 Mock 用于展示已取消的附着自动审批。',
      },
      output: '',
    },
  },
];
