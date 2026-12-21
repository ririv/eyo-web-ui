// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { REQUEST_SINGLE_LINE_FIELD_CLASS } from '@ririv/agent-ui';
import SshExecutionApprovalCard from './SshExecutionApprovalCard.svelte';
import * as m from '$lib/paraglide/messages.js';

it.each([null, 'suggested'])('连接框可补填或修改用户名 %s，未填写不能连接', async (initial) => {
  const target = document.createElement('div');
  const onDecide = vi.fn();
  const component = mount(SshExecutionApprovalCard, {
    target,
    props: {
      viewportHeight: 800,
      onDecide,
      request: {
        type: 'connect',
        threadId: 'thread',
        bindCurrentThread: true,
        passwordStatus: { type: 'notSaved' },
        profile: {
          id: 'profile',
          host: 'host.test',
          port: 22,
          username: initial,
          authentication: { type: 'password' },
          hostKeyVerification: { type: 'firstUse' },
          mode: { type: 'direct' },
          connectTimeoutMs: 10000,
          keepaliveIntervalMs: 30000,
          keepaliveMax: 3,
        },
        verification: {
          type: 'ready',
          verification: {
            type: 'sha256Fingerprint',
            fingerprint: 'SHA256:test',
          },
        },
      },
    },
  });
  try {
    flushSync();
    const username = target.querySelector<HTMLInputElement>('input[autocomplete="username"]')!;
    const password = target.querySelector<HTMLInputElement>('input[type="password"]')!;
    for (const className of REQUEST_SINGLE_LINE_FIELD_CLASS.split(' ')) {
      expect(username.classList.contains(className)).toBe(true);
      expect(password.classList.contains(className)).toBe(true);
    }
    const connect = [...target.querySelectorAll<HTMLButtonElement>('button')].find(
      (e) => e.textContent?.trim() === m.ssh_execution_approval_connect(),
    )!;
    expect(username.value).toBe(initial ?? '');
    const input = (node: HTMLInputElement, value: string) => {
      node.value = value;
      node.dispatchEvent(new Event('input', { bubbles: true }));
      flushSync();
    };
    input(password, 'secret');
    input(username, '');
    expect(connect.disabled).toBe(true);
    input(username, ' selected ');
    expect(connect.disabled).toBe(false);
    connect.click();
    expect(onDecide).toHaveBeenCalledWith({
      type: 'connect',
      username: 'selected',
      authentication: { type: 'password', password: 'secret' },
    });
  } finally {
    await unmount(component);
  }
});
