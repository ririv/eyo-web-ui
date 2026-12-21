// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import McpEditor from './McpEditor.svelte';
import * as m from '$lib/paraglide/messages.js';

let component: ReturnType<typeof mount>;
afterEach(async () => {
  if (component) await unmount(component);
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('保存失败保留表单，重试成功才关闭', async () => {
  const onSave = vi.fn().mockRejectedValueOnce(new Error('离线')).mockResolvedValueOnce(undefined);
  const onClose = vi.fn();
  const host = document.createElement('div');
  document.body.append(host);
  component = mount(McpEditor, {
    target: host,
    props: {
      onSave,
      onClose,
      initialConfig: {
        transport: 'stdio',
        name: 'test',
        command: 'node',
        args: [],
        env: {},
        enabled: true,
      },
    },
  });
  flushSync();
  const save = Array.from(host.querySelectorAll('button')).find((button) =>
    button.textContent?.includes(m.plugins_mcp_save_server()),
  )!;
  save.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  flushSync();
  expect(onClose).not.toHaveBeenCalled();
  expect(host.querySelector<HTMLInputElement>('input')?.value).toBe('test');
  save.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  flushSync();
  expect(onClose).toHaveBeenCalledOnce();
});

it.each([
  { button: m.plugins_mcp_add_argument(), field: m.plugins_mcp_argument_label({ index: 1 }), http: false },
  { button: m.plugins_mcp_add_env_var(), field: m.plugins_mcp_env_key(), http: false },
  { button: m.plugins_mcp_add_header(), field: m.plugins_mcp_header_name(), http: true },
])('点击 $button 只对新行使用展开动画', async ({ button, field, http }) => {
  const animate = vi.spyOn(Element.prototype, 'animate');
  const host = document.body.appendChild(document.createElement('div'));
  component = mount(McpEditor, {
    target: host,
    props: {
      onSave: vi.fn(),
      initialConfig: http
        ? { transport: 'streamable_http', name: 'test', url: 'https://example.test/mcp', httpHeaders: {}, envHttpHeaders: {}, enabled: true }
        : { transport: 'stdio', name: 'test', command: 'node', args: [], env: {}, enabled: true },
    },
  });
  flushSync();
  expect(animate).not.toHaveBeenCalled();
  host.querySelector<HTMLButtonElement>(`[aria-label="${button}"]`)!.click();
  flushSync();
  const input = host.querySelector<HTMLInputElement>(`input[aria-label="${field}"]`)!;
  expect(input).not.toBeNull();
  expect(animate.mock.contexts.some((node) => node instanceof Element && node.contains(input))).toBe(true);
});
