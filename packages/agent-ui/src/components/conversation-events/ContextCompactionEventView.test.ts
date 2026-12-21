// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { getLocale, setLocale } from '../../paraglide/runtime.js';
import ContextCompactionEventView from './ContextCompactionEventView.svelte';

let target: HTMLDivElement;
let component: ReturnType<typeof mount>;
let locale: ReturnType<typeof getLocale>;

beforeEach(() => {
  locale = getLocale();
  void setLocale('zh', { reload: false });
  target = document.createElement('div');
  document.body.append(target);
});
afterEach(async () => {
  await unmount(component);
  target.remove();
  void setLocale(locale, { reload: false });
});

describe('压缩提示', () => {
  it.each([
    ['running', '正在压缩上下文'],
    ['completed', '上下文已压缩'],
    ['failed', '上下文压缩失败'],
    ['interrupted', '上下文压缩已中断'],
  ] as const)('%s 显示对应文案，只有运行状态使用共享流光', (status, label) => {
    component = mount(ContextCompactionEventView, {
      target,
      props: { item: { id: 'test', status } },
    });
    flushSync();
    expect(target.querySelector('[role="status"]')?.textContent).toContain(label);
    expect(Boolean(target.querySelector('.shimmer-surface'))).toBe(status === 'running');
  });
});
