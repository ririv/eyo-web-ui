// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, unmount, type Snippet } from 'svelte';
import { agentUiHostContext } from '../../host.js';
import { ApprovalKind, type PendingApproval } from '../../model/index.js';
import ApprovalCard from './ApprovalCard.svelte';
import ApprovalCardViewportTestHarness from './ApprovalCardViewportTestHarness.svelte';

let host: HTMLElement;
let component: ReturnType<typeof mount> | null = null;

function render(feedback?: Snippet) {
  const onApprove = vi.fn();
  const approval: PendingApproval = {
    id: 'approval-1',
    kind: ApprovalKind.Exec,
    environment: { type: 'unreported' },
    command: 'printf '.repeat(500),
    grantRoot: '/workspace/allowed',
    options: [
      { id: 'accept', label: '允许执行', intent: 'approve' },
      {
        id: 'acceptWithExecpolicyAmendment',
        label: '允许并记住命令前缀',
        code: 'very-long-command-prefix/'.repeat(50),
        intent: 'approve',
      },
      { id: 'cancel', label: '拒绝并说明', intent: 'cancel' },
    ],
  };

  component = mount(ApprovalCard, {
    target: host,
    props: {
      approval,
      viewportHeight: 800,
      remainingRequests: 2,
      feedback,
      onDeny: vi.fn(),
      onApprove,
    },
  });
  flushSync();
  return { onApprove };
}

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
});

afterEach(() => {
  if (component) void unmount(component);
  component = null;
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('审批标题用手掌图标并保留黄色', () => {
  render();
  const title = host.querySelector('.request-card-content h3');
  expect(title?.parentElement?.querySelector('svg.lucide-hand.text-warning')).not.toBeNull();
});

it('提交反馈在卡片内的操作区占一整行，位于操作按钮上方', () => {
  render(createRawSnippet(() => ({ render: () => '<div role="alert">回复发送失败</div>' })));
  const actions = host.querySelector('.request-card-surface .request-card-actions');
  expect(actions?.firstElementChild?.classList.contains('col-span-full')).toBe(true);
  expect(actions?.firstElementChild?.querySelector('[role="alert"]')?.textContent).toBe('回复发送失败');
  expect(actions?.querySelector('button')).not.toBeNull();
});

it('审批预览保留 Agent 自己的 Shell，详情才展示执行器加的外层', () => {
  const script = "sh -c 'echo hello'";
  const launch = "/system/bin/sh -c \"sh -c 'echo hello'\"";
  component = mount(ApprovalCard, {
    target: host,
    props: {
      viewportHeight: 600,
      approval: {
        id: 'wrapped-approval',
        kind: ApprovalKind.Exec,
        environment: { type: 'unreported' },
        command: launch,
        displayCommand: script,
      },
      onDeny: vi.fn(),
      onApprove: vi.fn(),
    },
  });
  flushSync();
  expect(host.querySelector('pre')?.textContent).toBe(script);
  const button = host.querySelector<HTMLButtonElement>('button[aria-controls]');
  const details = document.getElementById(button?.getAttribute('aria-controls') ?? '');
  expect(details?.getAttribute('aria-hidden')).toBe('true');
  button?.click();
  flushSync();
  expect(details?.getAttribute('aria-hidden')).toBe('false');
  expect(details?.querySelector('pre')?.textContent).toBe(launch);
});

it('额外权限按类别计数，可独立查看明细，不展示执行目录', () => {
  // jsdom 不计算布局；这里只验证分类切换的 DOM，尺寸过渡在浏览器验证。
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
    },
  );
  const summary = 'read /data/shared';
  component = mount(ApprovalCard, {
    target: host,
    props: {
      viewportHeight: 500,
      approval: {
        id: 'permission',
        kind: ApprovalKind.Permissions,
        environment: { type: 'unreported' },
        command: summary,
        permissionRules: [
          { type: 'network', enabled: true },
          { type: 'fileSystem', access: 'read', target: '/data/shared' },
          { type: 'fileSystem', access: 'read', target: '/data/reference;12' },
          { type: 'fileSystem', access: 'write', target: '/data/output' },
        ],
        cwd: '/data/workspace',
      },
      onDeny: vi.fn(),
      onApprove: vi.fn(),
    },
  });
  flushSync();

  const controls = Array.from(host.querySelectorAll<HTMLButtonElement>('button[aria-expanded]'));
  expect(controls.map((button) => button.getAttribute('aria-label'))).toEqual([
    'Network · 1',
    'Read · 2',
    'Write · 1',
  ]);
  expect(controls.map((button) => button.textContent?.trim())).toEqual(['1', '2', '1']);
  const [network, read, write] = controls;
  const detailsId = read.getAttribute('aria-controls')!;
  expect(controls.map((button) => button.getAttribute('aria-controls'))).toEqual([
    detailsId,
    detailsId,
    detailsId,
  ]);
  const panel = document.getElementById(detailsId)!;
  expect(panel.getAttribute('aria-hidden')).toBe('true');
  read.click();
  flushSync();
  expect(read.getAttribute('aria-expanded')).toBe('true');
  expect(panel.textContent).toContain('/data/reference;12');
  expect(panel.getAttribute('aria-hidden')).toBe('false');
  write.click();
  flushSync();
  expect(write.getAttribute('aria-expanded')).toBe('true');
  expect(read.getAttribute('aria-expanded')).toBe('false');
  expect(document.getElementById(detailsId)).toBe(panel);
  expect(panel.querySelectorAll('li')).toHaveLength(1);
  expect(panel.textContent).toContain('/data/output');
  expect(host.textContent).not.toContain('/data/reference;12');
  write.click();
  flushSync();
  expect(write.getAttribute('aria-expanded')).toBe('false');
  expect(network.getAttribute('aria-expanded')).toBe('false');
  expect(panel.getAttribute('aria-hidden')).toBe('true');
  expect(host.textContent).not.toContain('/data/workspace');
  expect(host.textContent).not.toContain(summary);
});

it('具体改动首次展开才渲染，收起时保留差异供动画裁切', () => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  component = mount(ApprovalCard, {
    target: host,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn() }),
    props: {
      viewportHeight: 500,
      approval: {
        id: 'patch',
        kind: ApprovalKind.Patch,
        environment: { type: 'unreported' },
        command: 'File change request',
      },
      patchSummary: {
        lines: ['Add · docs/example.md'],
        waiting: 'Waiting for files',
        changes: [{ path: 'docs/example.md', kind: { type: 'add' }, diff: '+example text' }],
        diffLabel: 'View exact changes',
      },
      onDeny: vi.fn(),
      onApprove: vi.fn(),
    },
  });
  flushSync();

  const trigger = host.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
  const region = document.getElementById(trigger.getAttribute('aria-controls')!)!;
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(region.textContent).not.toContain('example text');
  trigger.click();
  flushSync();
  expect(trigger.getAttribute('aria-expanded')).toBe('true');
  expect(region.classList.contains('grid-rows-[1fr]')).toBe(true);
  expect(region.getAttribute('aria-hidden')).toBe('false');
  expect(region.textContent).toContain('example text');
  trigger.click();
  flushSync();
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  expect(region.classList.contains('grid-rows-[0fr]')).toBe(true);
  expect(region.getAttribute('aria-hidden')).toBe('true');
  expect(region.textContent).toContain('example text');
});

it('命令审批仍可展开工作目录和解析后的读取动作', () => {
  component = mount(ApprovalCard, {
    target: host,
    props: {
      viewportHeight: 500,
      approval: {
        id: 'command',
        kind: ApprovalKind.Exec,
        environment: { type: 'unreported' },
        cwd: '/data/workspace',
        command: 'sed -n 1p README.md',
        commandActions: [
          {
            type: 'read',
            command: 'sed -n 1p README.md',
            name: 'README.md',
            path: '/data/workspace/README.md',
          },
        ],
      },
      onDeny: vi.fn(),
      onApprove: vi.fn(),
    },
  });
  flushSync();

  const details = host.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
  const content = document.getElementById(details.getAttribute('aria-controls')!)!;
  expect(details.getAttribute('aria-expanded')).toBe('false');
  expect(content.classList.contains('grid-rows-[0fr]')).toBe(true);
  details.click();
  flushSync();
  expect(details.getAttribute('aria-expanded')).toBe('true');
  expect(content.classList.contains('grid-rows-[1fr]')).toBe(true);
  expect(content.textContent).toContain('Working directory: /data/workspace');
  expect(content.textContent).toContain('README.md');
});

describe('审批卡可用高度', () => {
  it('键盘逐帧变高与取消时更新同一张卡片，不重建命令和审批操作', () => {
    const onApprove = vi.fn();
    const onDeny = vi.fn();
    component = mount(ApprovalCardViewportTestHarness, {
      target: host,
      props: {
        approval: {
          id: 'request',
          kind: ApprovalKind.Exec,
          command: 'pwd',
          environment: { type: 'unreported' },
          options: [{ id: 'acceptForSession', label: '允许本次会话', intent: 'approve' }],
        },
        onApprove,
        onDeny,
      },
    });
    flushSync();
    const surface = host.querySelector<HTMLElement>('.request-card-surface')!;
    const command = surface.querySelector('pre');
    const approve = surface.querySelector('button')!;
    for (const height of [520.5, 430, 680, 800]) {
      host.querySelector<HTMLButtonElement>(`button[data-height="${height}"]`)!.click();
      flushSync();
      expect(host.querySelector('.request-card-surface')).toBe(surface);
      expect(surface.style.maxHeight).toContain(`${height}px`);
      expect(surface.style.maxHeight).not.toContain('--app-visual-viewport-height');
      expect(surface.querySelector('pre')).toBe(command);
      expect(surface.querySelector('button')).toBe(approve);
    }
    expect(onApprove).not.toHaveBeenCalled();
    expect(onDeny).not.toHaveBeenCalled();
    approve.click();
    expect(onApprove).toHaveBeenCalledExactlyOnceWith('acceptForSession');
  });

  it('长内容独立滚动且操作按钮保留在滚动区外', () => {
    render();

    const surface = host.querySelector<HTMLElement>('.request-card-surface');
    const content = host.querySelector<HTMLElement>('.request-card-content');
    const actions = host.querySelector<HTMLElement>('.request-card-actions');
    if (!surface || !content || !actions) throw new Error('没有找到审批卡结构');

    expect(content.textContent).toContain('Granted directory: /workspace/allowed');
    const heading = content.querySelector('h3')!;
    expect(heading.parentElement?.textContent).toContain('2 more requests waiting');
    expect(surface.style.maxHeight).toContain('800px');
    expect(content.classList.contains('overflow-y-auto')).toBe(true);
    expect(content.contains(actions)).toBe(false);
    expect(actions.classList.contains('shrink-0')).toBe(true);
    expect(actions.classList.contains('overflow-y-auto')).toBe(true);

    const longOption = Array.from(actions.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('very-long-command-prefix'),
    );
    expect(longOption?.hasAttribute('title')).toBe(false);
    expect(longOption?.querySelector('[style*="shield-check.svg"]')).not.toBeNull();
    expect(longOption?.className).not.toContain('active:scale');
    expect(longOption?.querySelector('span.truncate')).not.toBeNull();
    expect(longOption?.querySelector('code')?.textContent).toBe(
      'very-long-command-prefix/'.repeat(50),
    );
  });

  it('长按显示完整前缀，松手不执行审批，下一次短按正常提交', () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    const { onApprove } = render();
    const button = Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find((entry) =>
      entry.textContent?.includes('允许并记住命令前缀'),
    )!;
    const touch = (type: string) =>
      button.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          pointerType: 'touch',
          pointerId: 1,
          isPrimary: true,
        }),
      );

    touch('pointerdown');
    flushSync();
    vi.advanceTimersByTime(450);
    flushSync();
    const preview = document.querySelector('[role="tooltip"]')!;
    expect(preview.id).toBe(button.getAttribute('aria-describedby'));
    expect(preview.querySelector('code')?.textContent).toBe('very-long-command-prefix/'.repeat(50));
    touch('pointerup');
    flushSync();
    button.click();
    expect(onApprove).not.toHaveBeenCalled();
    expect(document.body.contains(preview)).toBe(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    flushSync();
    expect(document.body.contains(preview)).toBe(false);

    touch('pointerdown');
    touch('pointerup');
    button.click();
    expect(onApprove).toHaveBeenCalledExactlyOnceWith('acceptWithExecpolicyAmendment');
  });
});

it('为四种权限决定显示图标，保留按钮文字和原始动作', () => {
  const onApprove = vi.fn();
  const options = [
    { id: 'turn', label: '仅本轮允许', intent: 'approve' },
    { id: 'strictTurn', label: '本轮允许并严格复核', intent: 'approve' },
    { id: 'session', label: '本会话允许', intent: 'approve' },
    { id: 'decline', label: '拒绝', intent: 'deny' },
  ] as const;
  component = mount(ApprovalCard, {
    target: host,
    props: {
      approval: {
        id: 'permission',
        kind: ApprovalKind.Permissions,
        environment: { type: 'unreported' },
        command: 'network',
        options: [...options],
      },
      viewportHeight: 500,
      onDeny: vi.fn(),
      onApprove,
    },
  });
  flushSync();
  const actions = Array.from(
    host.querySelectorAll<HTMLButtonElement>('.request-card-actions button'),
  );
  expect(actions.map((button) => button.textContent?.trim())).toEqual(
    options.map(({ label }) => label),
  );
  expect(
    actions.map((button) => button.querySelector('[aria-hidden="true"]')?.getAttribute('style')),
  ).toEqual(
    ['check', 'shield-check', 'check-check', 'close'].map((icon) =>
      expect.stringContaining(`/interaction/${icon}.svg`),
    ),
  );
  for (const button of actions) button.click();
  expect(onApprove.mock.calls).toEqual(options.map(({ id }) => [id]));
});

it('按服务端选项原样回复持久拒绝，不降成单次拒绝', () => {
  const onDeny = vi.fn();
  const onApprove = vi.fn();
  component = mount(ApprovalCard, {
    target: host,
    props: {
      viewportHeight: 500,
      approval: {
        id: 'network',
        kind: ApprovalKind.Exec,
        environment: { type: 'unreported' },
        command: 'curl https://example.com',
        options: [
          { id: 'network:deny:example.com', label: '以后阻止 example.com', intent: 'deny' },
        ],
      },
      onDeny,
      onApprove,
    },
  });
  flushSync();
  host.querySelector('button')!.click();
  expect(onApprove).toHaveBeenCalledWith('network:deny:example.com');
  expect(onDeny).not.toHaveBeenCalled();
});

it.each([
  { type: 'identified', environmentId: 'local' } as const,
  { type: 'identified', environmentId: 'ssh:linux' } as const,
  { type: 'unreported' } as const,
])('审批不展示执行环境：$type', (environment) => {
  component = mount(ApprovalCard, {
    target: host,
    props: {
      viewportHeight: 500,
      approval: { id: 'request', kind: ApprovalKind.Exec, command: 'pwd', environment },
      onDeny: vi.fn(),
      onApprove: vi.fn(),
    },
  });
  flushSync();
  expect(host.textContent).toContain('pwd');
  expect(host.textContent).not.toMatch(
    /Execution environment|This device|ssh:linux|Not reported|Name unavailable/,
  );
});
