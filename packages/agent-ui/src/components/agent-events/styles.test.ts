import { describe, expect, it } from 'vitest';
import agentEventRow from './AgentEventRow.svelte?raw';
import { AGENT_EVENT_LINE_CLASS, AGENT_EVENT_SCOPE_CLASS, AGENT_EVENT_TITLE_TEXT_CLASS } from './styles.js';

it('Agent 事件标题不覆盖外层的主题行高', () => {
  expect(AGENT_EVENT_TITLE_TEXT_CLASS).not.toMatch(/(?:^|\s)leading-/);
});

it('纯触屏未滑开的参数槽裁掉隐藏图标，不把溢出带到消息列表', () => {
  expect(agentEventRow).toMatch(
    /@media \(hover: none\)\s*\{\s*\.agent-event-header:not\(\[data-arguments-swipe\]\)\s*>\s*\.agent-event-arguments-slot\s*\{[^}]*overflow:\s*clip;/,
  );
});

describe('Agent 事件轨道颜色', () => {
  it('始终以一半不透明度复用当前事件图标颜色', () => {
    expect(AGENT_EVENT_LINE_CLASS).toContain(
      'var(--color-chat-event-current-icon)_50%,transparent',
    );
    for (const scopeClass of Object.values(AGENT_EVENT_SCOPE_CLASS)) {
      expect(scopeClass).not.toContain('--color-chat-event-current-line');
    }
  });
});
