// @vitest-environment jsdom
import { mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import type { McpRegistryServer } from '$lib/plugins/mcpRegistry';
import * as m from '$lib/paraglide/messages.js';
import McpRegistryServerPage from './McpRegistryServerPage.svelte';

it('顶部连接按钮保持在滚动区外，并提交当前完整编辑器的值', async () => {
  const server: McpRegistryServer = {
    name: 'demo/remote', title: 'Remote',
    description: null, version: null, websiteUrl: null, repositoryUrl: null, iconUrl: null, githubStars: null,
    connections: [{ type: 'remote', url: 'https://demo.example/mcp', headers: [], inputs: [] }],
  };
  const target = document.body.appendChild(document.createElement('div'));
  const onSave = vi.fn(async () => {});
  const view = mount(McpRegistryServerPage, { target, props: { server, configs: {}, width: '3xl', onSave } });
  const connect = () => [...target.querySelectorAll('button')].filter(
    (node) => node.textContent?.trim() === m.plugins_mcp_registry_connect(),
  );
  try {
    await tick();
    const [action] = connect();
    expect(connect()).toHaveLength(1);
    expect(target.querySelector('header')?.contains(action)).toBe(true);
    expect(action.closest('.overlay-scrollbar-target')).toBeNull();
    target.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')!.click();
    await tick();
    expect(connect()).toEqual([action]);
    const url = target.querySelector<HTMLInputElement>('#mcp-url')!;
    url.value = '';
    url.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    expect(action.disabled).toBe(true);
    url.value = 'https://configured.example/mcp';
    url.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    expect(action.disabled).toBe(false);
    action.click();
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      transport: 'streamable_http', url: 'https://configured.example/mcp',
    })));
  } finally {
    await unmount(view);
    target.remove();
  }
});
