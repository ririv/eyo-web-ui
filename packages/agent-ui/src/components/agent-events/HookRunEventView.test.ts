// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import HookRunEventView from './HookRunEventView.svelte';
import type { HookRunItem } from '../../model/index.js';
import { getLocale, setLocale } from '../../paraglide/runtime.js';
import { hookEventLabel, hookStatusLabel, hookEntryLabel } from './hookLabels.js';

let host: HTMLElement;
let component: ReturnType<typeof mount> | null;
let originalLocale: ReturnType<typeof getLocale>;

beforeEach(() => {
  originalLocale = getLocale();
  void setLocale('zh', { reload: false });
  host = document.createElement('div');
  document.body.append(host);
});
afterEach(async () => {
  if (component) await unmount(component);
  component = null;
  host.remove();
  void setLocale(originalLocale, { reload: false });
});

function render(overrides: Partial<HookRunItem> = {}, expanded = false) {
  const onToggle = vi.fn();
  component = mount(HookRunEventView, {
    target: host,
    props: {
      data: {
        id: 'hook',
        eventName: 'postToolUse',
        status: 'completed',
        statusMessage: null,
        entries: [{ kind: 'context', text: '{"count":2,"ok":true}' }],
        ...overrides,
      },
      expanded,
      onToggle,
    },
  });
  flushSync();
  return onToggle;
}

describe('钩子事件展示', () => {
  it('使用统一可折叠标题，收起时不挂载详情', () => {
    const onToggle = render();
    const header = host.querySelector<HTMLButtonElement>('button.chat-agent-event-row')!;
    expect(header.textContent).toContain('工具调用后');
    expect(header.textContent).toContain('已完成');
    expect(header.getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('pre')).toBeNull();
    header.click();
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('展开后复用 JSON 格式化、高亮和可选择详情', () => {
    render({}, true);
    expect(host.querySelector('pre')?.textContent).toBe('{\n  "count": 2,\n  "ok": true\n}');
    expect(host.querySelector('code .hljs-attr')).not.toBeNull();
    expect(host.querySelector('.selectable-content section')?.getAttribute('aria-label')).toBe(
      '上下文',
    );
  });

  it('保留分类与原文，不解释工具返回的 HTML', () => {
    render(
      {
        entries: [
          { kind: 'warning', text: '<img src=x onerror=alert(1)>' },
          { kind: 'error', text: '第一行\n第二行' },
        ],
      },
      true,
    );
    expect(host.querySelector('[aria-label="警告"] pre')?.textContent).toBe(
      '<img src=x onerror=alert(1)>',
    );
    expect(host.querySelector('[aria-label="错误"] pre')?.textContent).toBe('第一行\n第二行');
    expect(host.querySelector('img')).toBeNull();
  });

  it('无输出时为非交互标题，保留运行状态文案', () => {
    render({ status: 'running', entries: [], statusMessage: '   ' });
    expect(host.querySelector('button.chat-agent-event-row')).toBeNull();
    expect(host.querySelector('[aria-expanded]')).toBeNull();
    expect(host.textContent).toContain('执行中');
  });

  it.each(['failed', 'blocked', 'stopped'] as const)('%s 保留本地化状态与徽标', (status) => {
    render({ status, entries: [] });
    expect(host.textContent).toContain(hookStatusLabel(status));
    // 徽标始终可访问；提示浮层只在悬浮或聚焦时挂载到 body。
    expect(host.querySelector('[role="button"][aria-label]')).not.toBeNull();
  });

  it('标题保留钩子提供的状态说明', () => {
    render({ statusMessage: '正在检查项目约束' });
    expect(host.textContent).toContain('正在检查项目约束');
  });
});

describe('钩子文案', () => {
  const events = [
    ['preToolUse', '工具调用前', 'Before tool use'],
    ['permissionRequest', '权限请求', 'Permission request'],
    ['postToolUse', '工具调用后', 'After tool use'],
    ['preCompact', '上下文压缩前', 'Before compaction'],
    ['postCompact', '上下文压缩后', 'After compaction'],
    ['sessionStart', '会话启动', 'Session start'],
    ['sessionEnd', '会话结束', 'Session end'],
    ['userPromptSubmit', '用户提示提交', 'Prompt submission'],
    ['subagentStart', '子代理启动', 'Subagent start'],
    ['subagentStop', '子代理停止', 'Subagent stop'],
    ['stop', '本轮结束前', 'Before turn completion'],
  ] as const;
  it.each(events)('%s 支持中英文，切换语言不缓存旧文案', (event, zh, en) => {
    expect(hookEventLabel(event)).toBe(zh);
    void setLocale('en', { reload: false });
    expect(hookEventLabel(event)).toBe(en);
  });

  it.each([
    ['running', '执行中', 'Running'],
    ['completed', '已完成', 'Completed'],
    ['failed', '执行失败', 'Failed'],
    ['blocked', '已阻断', 'Blocked'],
    ['stopped', '已停止', 'Stopped'],
  ] as const)('%s 状态本地化', (status, zh, en) => {
    expect(hookStatusLabel(status)).toBe(zh);
    void setLocale('en', { reload: false });
    expect(hookStatusLabel(status)).toBe(en);
  });

  it.each([
    ['warning', '警告', 'Warning'],
    ['stop', '停止', 'Stop'],
    ['feedback', '反馈', 'Feedback'],
    ['context', '上下文', 'Context'],
    ['error', '错误', 'Error'],
  ] as const)('%s 输出分类本地化', (kind, zh, en) => {
    expect(hookEntryLabel(kind)).toBe(zh);
    void setLocale('en', { reload: false });
    expect(hookEntryLabel(kind)).toBe(en);
  });
});
