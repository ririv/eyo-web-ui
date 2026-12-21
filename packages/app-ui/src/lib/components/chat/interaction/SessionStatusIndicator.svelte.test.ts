// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import SessionStatusIndicator from './SessionStatusIndicator.svelte';
import * as m from '$lib/paraglide/messages.js';
import type { EnvironmentConnectionStatus } from '$lib/types';

const failed: EnvironmentConnectionStatus = {
  state: 'failed',
  environmentId: 'ssh:mac-mini',
  name: 'mac-mini',
  error: 'Connection refused',
};

it('重连期间弹层保持打开，依次显示连接中和已连接', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  let finish = () => {};
  const props = $state({
    mcp: null,
    environment: failed as EnvironmentConnectionStatus | null,
    onReconnectEnvironment: () => new Promise<void>((resolve) => (finish = resolve)),
  });
  const component = mount(SessionStatusIndicator, { target: host, props });
  const trigger = () => host.querySelector<HTMLButtonElement>('button[aria-expanded]');
  const popoverText = () => document.body.textContent ?? '';
  try {
    flushSync();
    trigger()!.click();
    flushSync();
    document.querySelector<HTMLButtonElement>(`button[aria-label="${m.chat_environment_reconnect()}"]`)!.click();
    props.environment = null;
    flushSync();
    expect(document.querySelector(`button[aria-label="${m.chat_mcp_state_starting()}"]`)).toHaveProperty('disabled', true);

    finish();
    await tick();
    await Promise.resolve();
    flushSync();
    expect(popoverText()).toContain(m.chat_mcp_state_ready());
    expect(trigger()?.getAttribute('aria-label')).toBe(m.chat_environment_connected_short({ name: 'mac-mini' }));

  } finally {
    await unmount(component);
    host.remove();
  }
});
