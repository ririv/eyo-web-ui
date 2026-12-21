// @vitest-environment jsdom
import { flushSync, mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import type { BridgeClient } from '$lib/appServer';
import { testExecutionEnvironmentService } from '$lib/executionProviders/sshStorageTestSupport';
import * as m from '$lib/paraglide/messages.js';
import SshConnectionForm from './SshConnectionForm.svelte';
import { SshConnectionEditor } from './sshConnectionEditor.svelte';

vi.hoisted(() => {
  // 共享组件在模块加载时读取媒体查询。
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  vi.stubGlobal('matchMedia', (media: string) => ({
    media,
    matches: media.includes('prefers-reduced-motion: reduce'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

function createEditorWithRemoteDesktop(): SshConnectionEditor {
  const bridge = {
    getPlatformOs: () => 'android',
    listConnectedExecutionProviders: () => [],
    listExecutionProviders: async () => ({ availability: 'available', providers: [] }),
  } as unknown as BridgeClient;
  const editor = new SshConnectionEditor(bridge, testExecutionEnvironmentService(bridge));
  editor.setAutoRemoteDesktop(true);
  return editor;
}

it('远程桌面开关与展开操作独立，默认收起并保留自定义端口', async () => {
  const editor = createEditorWithRemoteDesktop();

  const host = document.createElement('div');
  document.body.append(host);
  const form = mount(SshConnectionForm, { target: host, props: { editor, remoteDesktopAvailable: true } });
  try {
    const [toggle, reusePassword] = host.querySelectorAll<HTMLButtonElement>('[role="switch"]');
    expect(reusePassword.getAttribute('aria-checked')).toBe('true');
    flushSync(() => reusePassword.click());
    expect(reusePassword.getAttribute('aria-checked')).toBe('false');
    const disclosureButton = () => [...host.querySelectorAll<HTMLButtonElement>('button[aria-expanded]')]
      .find((button) => button.textContent?.trim() === m.execution_provider_remote_desktop_auto());
    const disclosure = disclosureButton()!;
    const portField = () => host.querySelector<HTMLInputElement>('#execution-provider-vnc-port');

    expect(disclosure.nextElementSibling).toBe(toggle);
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(disclosure.getAttribute('aria-expanded')).toBe('false');
    expect(portField()).toBeNull();

    flushSync(() => disclosure.click());
    expect(portField()?.value).toBe('5900');
    flushSync(() => editor.setRemoteDesktopPort('5901'));

    flushSync(() => disclosure.click());
    expect(disclosure.getAttribute('aria-expanded')).toBe('false');
    flushSync(() => disclosure.click());
    expect(portField()?.value).toBe('5901');

    flushSync(() => toggle.click());
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    flushSync(() => toggle.click());
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(editor.remoteDesktop).toEqual({ type: 'enabled', port: '5900', macScreenSharingAuth: 'prompt' });
    expect(disclosureButton()?.getAttribute('aria-expanded')).toBe('false');
  } finally {
    await unmount(form);
    host.remove();
  }
});

it('构建关闭远程桌面时隐藏已保存配置的连接选项', async () => {
  const editor = createEditorWithRemoteDesktop();

  const host = document.createElement('div');
  document.body.append(host);
  const form = mount(SshConnectionForm, { target: host, props: { editor, remoteDesktopAvailable: false } });
  try {
    expect(host.textContent).not.toContain(m.execution_provider_remote_desktop_title());
    expect(host.querySelector('#execution-provider-vnc-port')).toBeNull();
    expect(editor.remoteDesktop.type).toBe('enabled');
  } finally {
    await unmount(form);
    host.remove();
  }
});

it('切换 SSH 认证方式时复用同一块选中滑块', async () => {
  const editor = createEditorWithRemoteDesktop();
  const host = document.body.appendChild(document.createElement('div'));
  const form = mount(SshConnectionForm, { target: host, props: { editor, remoteDesktopAvailable: false } });
  try {
    const method = host.querySelector('[role="radiogroup"]#execution-provider-auth-method')!;
    const [password, privateKey] = method.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    const indicator = method.querySelector<HTMLElement>('[data-selection-indicator]')!;
    const initial = indicator.style.transform;
    expect(password.getAttribute('aria-checked')).toBe('true');
    flushSync(() => privateKey.click());
    expect(privateKey.getAttribute('aria-checked')).toBe('true');
    expect(method.querySelector('[data-selection-indicator]')).toBe(indicator);
    expect(indicator.style.transform).not.toBe(initial);
    flushSync(() => password.click());
    expect(indicator.style.transform).toBe(initial);
  } finally {
    await unmount(form);
    host.remove();
  }
});

it.each([false, true])('高级设置展开和收起遵守减少动态效果设置（%s）', async (reduceMotion) => {
  const matchMedia = window.matchMedia;
  using media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...matchMedia(query),
    matches: reduceMotion && query.includes('prefers-reduced-motion: reduce'),
  }));
  const animate = Element.prototype.animate;
  using animation = vi.spyOn(Element.prototype, 'animate').mockImplementation(
    function (this: Element, ...args) {
      const playback = animate.apply(this, args);
      let canceled = false;
      playback.cancel = () => { canceled = true; };
      queueMicrotask(() => {
        if (!canceled) playback.onfinish?.call(playback, new Event('finish') as AnimationPlaybackEvent);
      });
      return playback;
    },
  );
  const editor = createEditorWithRemoteDesktop();
  const host = document.body.appendChild(document.createElement('div'));
  const form = mount(SshConnectionForm, { target: host, props: { editor, remoteDesktopAvailable: false } });
  try {
    const disclosure = host.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    const verification = () => host.querySelector('#execution-provider-verification-method');
    expect(disclosure.getAttribute('aria-expanded')).toBe('false');
    expect(verification()).toBeNull();

    const heightAnimations = () => animation.mock.calls.filter(([frames, options]) =>
      typeof options === 'object' && Number(options.duration) > 0 &&
      Array.isArray(frames) && frames.some((frame) => 'height' in frame),
    );
    flushSync(() => disclosure.click());
    expect(disclosure.getAttribute('aria-expanded')).toBe('true');
    expect(verification()).not.toBeNull();
    await tick();
    await tick();
    expect(heightAnimations()).toHaveLength(reduceMotion ? 0 : 1);

    animation.mockClear();
    flushSync(() => disclosure.click());
    expect(disclosure.getAttribute('aria-expanded')).toBe('false');
    await vi.waitFor(() => expect(verification()).toBeNull());
    expect(heightAnimations()).toHaveLength(reduceMotion ? 0 : 1);
  } finally {
    await unmount(form);
    host.remove();
  }
});
