// @vitest-environment jsdom
import { mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import { OPEN_REMOTE_DESKTOP_PICKER } from '$lib/android/remoteDesktop';
import * as m from '$lib/paraglide/messages.js';
import LocalRemoteDesktop from './LocalRemoteDesktop.svelte';

it('从执行环境打开宿主的局域网远程桌面入口', async () => {
  const rpc = vi.fn(async () => ({}));
  const target = document.body.appendChild(document.createElement('div'));
  const view = mount(LocalRemoteDesktop, {
    target,
    context: new Map([[BRIDGE_CONTEXT_KEY, { rpc }]]),
  });
  try {
    const button = target.querySelector<HTMLButtonElement>('button');
    expect(button?.textContent).toContain(m.execution_provider_lan_desktop_find());
    button?.click();
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledExactlyOnceWith(OPEN_REMOTE_DESKTOP_PICKER, {}));
  } finally {
    await unmount(view);
    target.remove();
  }
});
