// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { userInputAnswerRows } from '../../presentation/userInputAnswerRows.js';
import * as m from '../../paraglide/messages.js';
import UserInputAnswerBubble from './UserInputAnswerBubble.svelte';

it('在无消息操作的气泡里展示已提交的回答，保密项不渲染原文', async () => {
  const rows = userInputAnswerRows({
    id: 'input',
    questions: [
      { id: 'layout', header: '布局', question: '你想选哪种布局？' },
      { id: 'secret', header: '访问令牌', question: '请输入访问令牌', isSecret: true },
      { id: 'optional', header: '补充', question: '还有补充吗？' },
    ],
    state: {
      type: 'answered',
      answers: {
        layout: ['紧凑布局', 'user_note: 保持两列'],
        secret: ['user_note: 不应进入 DOM 的值'],
        optional: [],
      },
    },
  });
  const host = document.createElement('div');
  const component = mount(UserInputAnswerBubble, { target: host, props: { rows } });
  try {
    flushSync();
    expect([...host.querySelectorAll('dt')].map((node) => node.textContent?.trim())).toEqual([
      '你想选哪种布局？',
      '请输入访问令牌',
    ]);
    expect([...host.querySelectorAll('dd')].map((node) => node.textContent?.trim())).toEqual([
      '紧凑布局\n保持两列',
      m.chat_request_user_input_secret_answer(),
    ]);
    expect(host.querySelector('button, [role="menu"]')).toBeNull();
    expect(host.textContent).not.toContain('不应进入 DOM 的值');
  } finally {
    await unmount(component);
  }
});
