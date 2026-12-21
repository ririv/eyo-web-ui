import { expect, it, vi } from 'vitest';
import { MOCK_SSH_PROFILE } from '$lib/bridge/mock/platform/sshStorage';
import type { SshConnectionDraft } from '$lib/executionProviders/sshConnectionProfile';
import type { SshExecutionApprovalRequest } from '$lib/executionProviders/sshExecutionApproval';
import { createFloatingInteractionForm } from './floatingInteractionForm';

function bridge() {
  return {
    approveCommand: vi.fn(),
    denyCommand: vi.fn(),
    respondUserInput: vi.fn(),
    resolveElicitation: vi.fn(),
    openAuthorizationUrl: vi.fn(),
  };
}

it('浮窗投影 MCP 必填规则，不发出空回执，仍可拒绝', async () => {
  const client = bridge();
  const form = createFloatingInteractionForm(client, 'assistant', {
    type: 'elicitation',
    value: {
      requestId: 'export-form',
      serverName: 'mock-export',
      message: '导出预览',
      mode: 'form',
      schema: {
        type: 'object',
        required: ['filename', 'format', 'copies'],
        properties: {
          filename: { type: 'string' },
          format: { type: 'string', enum: ['pdf'] },
          copies: { type: 'integer', description: 'Number of copies' },
          scale: { type: 'number' },
        },
      },
    },
  });
  expect(form.presentation.body).toMatchObject({
    type: 'form',
    fields: [
      { id: 'filename', required: 'nonblank' },
      { id: 'format', type: 'choice', required: true },
      {
        id: 'copies', style: 'integer', required: 'nonblank', help: 'Number of copies',
        placeholder: 'Enter an integer.', invalidMessage: 'Must be an integer',
      },
      { id: 'scale', style: 'number', placeholder: 'Enter a number. Decimals are allowed.', invalidMessage: 'Invalid number' },
    ],
  });
  const missingFormat = { filename: 'report', copies: '2' };
  expect(form.canSubmit(missingFormat)).toBe(false);
  await expect(form.respond('submit', missingFormat)).rejects.toThrow();
  expect(client.resolveElicitation).not.toHaveBeenCalled();
  await form.respond('cancel', {});
  expect(client.resolveElicitation).toHaveBeenLastCalledWith('assistant', 'export-form', 'decline');
  const complete = { ...missingFormat, format: 'pdf' };
  expect(form.canSubmit({ ...complete, copies: 'abc' })).toBe(false);
  expect(form.canSubmit({ ...complete, copies: '1.5' })).toBe(false);
  expect(form.canSubmit({ ...complete, scale: '1.5' })).toBe(true);
  expect(form.canSubmit(complete)).toBe(true);
  await form.respond('submit', complete);
  expect(client.resolveElicitation).toHaveBeenLastCalledWith(
    'assistant', 'export-form', 'accept', { ...complete, copies: 2 }, null,
  );
});

const observedHost = {
  host: MOCK_SSH_PROFILE.host,
  port: MOCK_SSH_PROFILE.port,
  algorithm: 'ssh-ed25519',
  sha256Fingerprint: 'SHA256:mock-current',
};

function sshForm(
  verification: Extract<SshExecutionApprovalRequest, { type: 'connect' }>['verification'],
  profile: SshConnectionDraft = MOCK_SSH_PROFILE,
) {
  const decide = vi.fn();
  const form = createFloatingInteractionForm(bridge(), 'assistant', {
    type: 'ssh',
    value: {
      requestId: 'ssh',
      decide,
      request: {
        type: 'connect',
        threadId: 'assistant',
        bindCurrentThread: true,
        profile,
        passwordStatus: { type: 'notSaved' },
        verification,
      },
    },
  });
  return { form, decide };
}

it('已验证的 SSH 显示连接名称与凭据，页脚勾选后才请求记住密码', async () => {
  const { form, decide } = sshForm({
    type: 'ready',
    verification: { type: 'knownHostsFile', path: '/mock/known_hosts' },
  });
  expect(form.presentation.details).toEqual([MOCK_SSH_PROFILE.displayName]);
  expect(form.presentation.body).toMatchObject({
    type: 'form',
    fields: [{ id: 'username' }, { id: 'secret', style: 'secret' }],
    footerToggle: { id: 'remember' },
  });
  await form.respond('submit', { username: ' demo ', secret: 'mock-secret', remember: false });
  expect(decide).toHaveBeenLastCalledWith({
    type: 'connect', username: 'demo', authentication: { type: 'password', password: 'mock-secret' },
  }, expect.any(Function));
  await form.respond('submit', { username: 'demo', secret: 'mock-secret', remember: true });
  expect(decide).toHaveBeenLastCalledWith({
    type: 'connect', username: 'demo',
    authentication: { type: 'password', password: 'mock-secret', remember: true },
  }, expect.any(Function));
});

it.each([
  { displayName: undefined, host: 'demo.internal', expected: 'demo.internal:22' },
  { displayName: '   ', host: '2001:db8::1', expected: '[2001:db8::1]:22' },
])('SSH 未命名时仅显示目标地址和端口：$expected', ({ displayName, host, expected }) => {
  const { form } = sshForm({
    type: 'ready',
    verification: { type: 'sha256Fingerprint', fingerprint: observedHost.sha256Fingerprint },
  }, { ...MOCK_SSH_PROFILE, displayName, host });
  expect(form.presentation.details).toEqual([expected]);
});

it('SSH 首次连接展示校验信息，指纹变化不允许提交凭据', async () => {
  const first = sshForm({ type: 'confirmFirstUse', observed: observedHost });
  expect(first.form.presentation.details[0]).toBe(MOCK_SSH_PROFILE.displayName);
  expect(first.form.presentation.details[1]).toContain(`${observedHost.host}:${observedHost.port}`);
  expect(first.form.presentation.details[2]).toBe(observedHost.sha256Fingerprint);
  const unnamed = sshForm({ type: 'confirmFirstUse', observed: observedHost }, {
    ...MOCK_SSH_PROFILE,
    displayName: undefined,
  });
  const endpoint = `${observedHost.host}:${observedHost.port}`;
  expect(unnamed.form.presentation.details[0]).toBe(endpoint);
  expect(unnamed.form.presentation.details.slice(1).join(' ')).not.toContain(endpoint);
  const changed = sshForm({
    type: 'hostKeyChanged',
    observed: observedHost,
    trusted: { ...observedHost, sha256Fingerprint: 'SHA256:mock-saved' },
  });
  expect(changed.form.presentation.details.slice(0, 2)).toEqual([
    MOCK_SSH_PROFILE.displayName,
    endpoint,
  ]);
  expect(changed.form.presentation.details.join(' ')).toContain('SHA256:mock-saved');
  expect(changed.form.presentation.details.join(' ')).toContain(observedHost.sha256Fingerprint);
  expect(changed.form.presentation.body).toEqual({ type: 'form', fields: [], footerToggle: null });
  expect(changed.form.presentation.actions.map(({ id }) => id)).toEqual(['cancel']);
  await expect(changed.form.respond('submit', {})).rejects.toThrow('待办操作已失效');
  expect(changed.decide).not.toHaveBeenCalled();
});

it('有理由时默认展示摘要，同时保留可展开的完整命令和目录', async () => {
  const client = bridge();
  const form = createFloatingInteractionForm(client, 'assistant', {
    type: 'approval',
    value: {
      id: 'request',
      kind: 'exec',
      command: 'printf "preview"',
      cwd: '/workspace/private',
      reason: '生成预览说明',
      environment: { type: 'unreported' },
      options: [
        { id: 'accept', label: '允许执行', intent: 'approve' },
        { id: 'decline', label: '拒绝', intent: 'deny' },
      ],
    },
  });
  expect(form.presentation.details).toEqual(['生成预览说明']);
  expect(form.presentation.command).toEqual({
    text: 'printf "preview"', cwd: '/workspace/private',
  });
  expect(form.presentation.actions.map(({ id }) => id)).toEqual(['accept', 'decline']);
  await form.respond('accept', {});
  expect(client.approveCommand).toHaveBeenCalledExactlyOnceWith(
    'assistant',
    'request',
    'exec',
    'accept',
  );
});

it('没有请求理由时，完整命令直接显示但不塞进摘要', () => {
  const form = createFloatingInteractionForm(bridge(), 'assistant', {
    type: 'approval',
    value: {
      id: 'request',
      kind: 'exec',
      command: 'printf "preview"',
      cwd: '/workspace/private',
      reason: ' ',
      environment: { type: 'unreported' },
    },
  });
  expect(form.presentation.details).toEqual([]);
  expect(form.presentation.command).toEqual({
    text: 'printf "preview"', cwd: '/workspace/private',
  });
  expect(form.presentation.actions.length).toBeGreaterThan(0);
});

it('仅有联网目标时，不生成命令详情', () => {
  const form = createFloatingInteractionForm(bridge(), 'assistant', {
    type: 'approval',
    value: {
      id: 'network-request',
      kind: 'exec',
      command: '',
      cwd: '/workspace/private',
      networkHost: 'example.invalid',
      environment: { type: 'unreported' },
    },
  });
  expect(form.presentation.details).toHaveLength(1);
  expect(form.presentation.details[0]).toContain('example.invalid');
  expect(form.presentation.command).toBeNull();
});

it('保留服务端区分的授权范围，只答复所选动作', async () => {
  const client = bridge();
  const form = createFloatingInteractionForm(client, 'assistant', {
    type: 'approval',
    value: {
      id: 'request',
      kind: 'permissions',
      command: 'network',
      permissionRules: [
        { type: 'network', enabled: true },
        { type: 'fileSystem', access: 'read', target: '/workspace/a;b' },
        { type: 'fileSystem', access: 'read', target: '/workspace/c' },
      ],
      cwd: '/workspace',
      environment: { type: 'unreported' },
      options: [
        { id: 'turn', label: '仅本轮', intent: 'approve' },
        { id: 'strictTurn', label: '严格复核', intent: 'approve' },
        { id: 'session', label: '本会话', intent: 'approve' },
        { id: 'decline', label: '拒绝', intent: 'deny' },
      ],
    },
  });
  expect(form.presentation.details).toEqual([]);
  expect(form.presentation.permissions).toMatchObject([
    { kind: 'network', entries: ['Allow network access'] },
    { kind: 'read', entries: ['/workspace/a;b', '/workspace/c'] },
  ]);
  expect(form.presentation.actions.map(({ id, icon }) => [id, icon])).toEqual([
    ['turn', 'check'],
    ['strictTurn', 'shield-check'],
    ['session', 'check-check'],
    ['decline', 'close'],
  ]);
  await expect(form.respond('unknown', {})).rejects.toThrow('待办操作已失效');
  expect(client.approveCommand).not.toHaveBeenCalled();
  await form.respond('turn', {});
  expect(client.approveCommand).toHaveBeenCalledExactlyOnceWith(
    'assistant',
    'request',
    'permissions',
    'turn',
  );
});

it('每页只包含一道题的字段，一次提交所有选项与说明，取消不携带草稿', async () => {
  const client = bridge();
  const form = createFloatingInteractionForm(client, 'assistant', {
    type: 'userInput',
    value: {
      id: 'request',
      questions: [
        {
          id: 'environment',
          header: '部署',
          question: '选环境',
          options: [{ label: '预发', description: '先在预发验证' }],
        },
        {
          id: 'details',
          header: '补充',
          question: '还有哪些注意事项？',
        },
      ],
    },
  });
  const body = form.presentation.body;
  expect(body.type).toBe('questionnaire');
  if (body.type !== 'questionnaire') throw new Error('预期问答分页');
  expect(body.pages.map((page) => page.fields.map((field) => field.id))).toEqual([
    ['choice:0', 'note:0'],
    ['note:1'],
  ]);
  expect(client.respondUserInput).not.toHaveBeenCalled();
  await form.respond('submit', {
    'choice:0': '预发',
    'note:0': ' 验证后停止 ',
    'note:1': '记录结果',
  });
  expect(client.respondUserInput).toHaveBeenCalledTimes(1);
  expect(client.respondUserInput).toHaveBeenLastCalledWith(
    'assistant',
    'request',
    JSON.stringify({ answers: {
      environment: { answers: ['预发', 'user_note: 验证后停止'] },
      details: { answers: ['user_note: 记录结果'] },
    } }),
    'answered',
  );
  await form.respond('cancel', { 'choice:0': '预发' });
  expect(client.respondUserInput).toHaveBeenLastCalledWith(
    'assistant',
    'request',
    JSON.stringify({ answers: { environment: { answers: [] }, details: { answers: [] } } }),
    'cancelled',
  );
});

it('MCP 打开链接和批准是两次独立操作', async () => {
  const client = bridge();
  const form = createFloatingInteractionForm(client, 'assistant', {
    type: 'elicitation',
    value: {
      requestId: 'mcp',
      serverName: 'mock',
      message: '登录',
      mode: 'url',
      url: 'https://example.invalid',
    },
  });
  await form.respond('openUrl', {});
  expect(client.openAuthorizationUrl).toHaveBeenCalledExactlyOnceWith('https://example.invalid');
  expect(client.resolveElicitation).not.toHaveBeenCalled();
  await form.respond('submit', {});
  expect(client.resolveElicitation).toHaveBeenCalledExactlyOnceWith(
    'assistant',
    'mcp',
    'accept',
    {},
    null,
  );
});

it('手机控制沿用原待办的允许与拒绝路径', async () => {
  const decide = vi.fn();
  const form = createFloatingInteractionForm(bridge(), 'assistant', {
    type: 'phoneControl',
    value: { requestId: 'phone', request: { type: 'adb', threadId: 'assistant' }, decide },
  });
  await form.respond('cancel', {});
  expect(decide).toHaveBeenLastCalledWith('decline', expect.any(Function));
  await form.respond('submit', {});
  expect(decide).toHaveBeenLastCalledWith('accept', expect.any(Function));
});
