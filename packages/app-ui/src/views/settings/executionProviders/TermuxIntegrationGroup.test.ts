// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import { MockTermuxIntegration } from '$lib/bridge/mock/platform/termuxIntegration';
import * as m from '$lib/paraglide/messages.js';
import TermuxIntegrationGroup from './TermuxIntegrationGroup.svelte';

let hidden = false;
beforeEach(() => {
  vi.useFakeTimers();
  hidden = false;
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  const media = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    Object.defineProperty(media(query), 'matches', { value: query === '(prefers-reduced-motion: reduce)' }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function advance(ms: number) {
  flushSync();
  await vi.advanceTimersByTimeAsync(ms);
  flushSync();
}

function setup(scenario: string) {
  const mock = new MockTermuxIntegration();
  mock.setScenario(scenario);
  const prepare = vi.fn(async () => {});
  const rpc = vi.fn((method: string) => mock.handle(method.slice('i-platform/termux/'.length)));
  const target = document.body.appendChild(document.createElement('div'));
  const view = mount(TermuxIntegrationGroup, {
    target,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc, prepareOnDeviceExecutor: prepare }]]),
  });
  const calls = (op: string) => rpc.mock.calls.filter(([method]) => method.endsWith('/' + op)).length;
  const click = (label: string) =>
    [...target.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)!.click();
  const close = async () => {
    await unmount(view);
    target.remove();
  };
  return { mock, calls, click, close, target, prepare };
}

it('安装检测不弹授权；主动授权后自动验证，未连通不循环发命令，打开 Termux 设置后自动登记', async () => {
  const app = setup('notInstalled');
  try {
    await advance(3000);
    app.mock.setScenario('needsPermission');
    await advance(3000);
    expect(app.calls('grant')).toBe(0);
    expect(app.calls('verify')).toBe(0);
    app.click(m.system_permission_grant());
    await advance(1500);
    expect(app.calls('grant')).toBe(1);
    expect(app.target.textContent).toContain(m.termux_setup_verifying());
    await advance(12000);
    expect(app.calls('verify')).toBe(1);
    expect(app.target.textContent).toContain(m.termux_setup_external_blocked_description());
    expect(app.prepare).not.toHaveBeenCalled();
    app.click(m.termux_setup_open());
    await advance(9000);
    expect(app.calls('verify')).toBe(2);
    expect(app.prepare).toHaveBeenCalledTimes(1);
    expect(app.target.textContent).toContain(m.termux_setup_verified());
  } finally {
    await app.close();
  }
});

it('返回前台立即检测，离开页面后不再登记或继续轮询', async () => {
  const app = setup('needsExternalApps');
  await advance(800);
  expect(app.calls('verify')).toBe(1);
  hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  app.mock.setScenario('ready');
  await advance(15000);
  expect(app.calls('status')).toBe(1);
  hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  await advance(1);
  expect(app.calls('verify')).toBe(2);
  await app.close();
  await advance(10000);
  expect(app.prepare).not.toHaveBeenCalled();
  expect(app.calls('status')).toBe(2);
});
