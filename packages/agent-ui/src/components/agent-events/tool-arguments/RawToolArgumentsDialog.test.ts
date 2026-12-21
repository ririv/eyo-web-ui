// @vitest-environment jsdom
import { flushSync, mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import { ExecStatus, type ClientToolCall } from '../../../model/index.js';
import * as m from '../../../paraglide/messages.js';
import RawToolArgumentsDialog from './RawToolArgumentsDialog.svelte';
import { clientToolArguments } from './clientToolArguments.js';
import { formatToolResultDetail } from './arguments.js';

it('截图中的 JSON 直接排版，保留数字原文、重复键及图片地址', () => {
  const text = '{"width":1080,"height":2400,"id":9007199254740993,"id":7}';
  const image = { type: 'inputImage', imageUrl: 'https://example.org/screen.jpg' };
  const value = [{ type: 'inputText', text }, image];
  const result = formatToolResultDetail({ type: 'json', value });
  expect(result).toContain('"width": 1080');
  expect(result).toContain('9007199254740993');
  expect(result.match(/"id":/g)).toHaveLength(2);
  expect(JSON.parse(result)[1]).toEqual(image);
  expect(value[0]).toEqual({ type: 'inputText', text });
});

it('单个 JSON 文本只展开一层，普通文字及不完整结果保持原样', () => {
  const show = (text: string) => formatToolResultDetail({ type: 'json', value: [{ type: 'inputText', text }] });
  const data = [{ text: '{"n":1}' }];
  expect(JSON.parse(show(JSON.stringify(data)))).toEqual(data);
  for (const text of ['123', '文本', '{"width":', 'a\nb']) {
    expect(JSON.parse(show(text))).toEqual([{ type: 'inputText', text }]);
  }
});

it('独立面板展示原始参数与结果，复制参数后保留焦点', async () => {
  const host = document.createElement('div');
  const trigger = document.createElement('button');
  document.body.append(host, trigger);
  trigger.focus();
  const original = Object.getOwnPropertyDescriptor(document, 'execCommand');
  const getDialog = () => document.querySelector('[role="dialog"]');
  const copiedText = JSON.stringify({ code: '908172' }, null, 2);
  const selection = vi.fn();
  const copy = vi.fn(() => {
    const field = document.activeElement as HTMLTextAreaElement;
    selection(field.closest('[role="dialog"]'), field.value);
    return true;
  });
  Object.defineProperty(document, 'execCommand', { configurable: true, value: copy });
  const onClose = vi.fn();
  const call: ClientToolCall = {
    id: 'pair', namespace: 'phone_control', tool: 'pair_adb', status: ExecStatus.Success,
    presentation: { type: 'generic', arguments: { code: '908172' } },
    output: '回执摘要', rawOutput: [{ type: 'inputText', text: '原始回执' }], imageUrls: [], durationMs: null,
  };
  const component = mount(RawToolArgumentsDialog, {
    target: host, props: { phase: 'open', source: clientToolArguments(call)!, onClose },
  });
  try {
    flushSync();
    await tick();
    const dialog = getDialog()!;
    const header = dialog.querySelector('h3')!.parentElement!;
    expect(header.classList.contains('pt-2')).toBe(true);
    expect(header.parentElement!.style.getPropertyValue('--dialog-padding-inline')).toBe('1rem');
    const card = dialog.querySelector('.tool-detail-card')!;
    expect(card.classList.contains('bg-transparent')).toBe(true);
    expect(card.classList.contains('border-border-subtle')).toBe(true);
    expect(JSON.parse(dialog.querySelector('pre')!.textContent!)).toEqual(JSON.parse(copiedText));
    expect(dialog.textContent).not.toContain('回执摘要');
    expect(dialog.contains(document.activeElement)).toBe(true);
    const result = dialog.querySelector(`section[aria-label="${m.msg_mcp_result()}"] pre`);
    expect(JSON.parse(result!.textContent!)).toEqual(call.rawOutput);
    const copyHost = dialog.querySelector('copy-button')!;
    const button = copyHost.shadowRoot!.querySelector('button')!;
    expect(button.title).toBe(m.msg_tool_copy_arguments());
    expect(document.activeElement).toBe(copyHost);
    expect(copyHost.shadowRoot!.activeElement).toBe(button);
    button.click();
    await tick();
    expect(copy).toHaveBeenCalledExactlyOnceWith('copy');
    expect(selection).toHaveBeenCalledExactlyOnceWith(dialog, copiedText);
    expect(button.classList.contains('copied')).toBe(true);
    expect(copyHost.shadowRoot!.activeElement).toBe(button);
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).toHaveBeenCalledOnce();
  } finally {
    await unmount(component);
    expect(document.activeElement).toBe(trigger);
    host.remove();
    trigger.remove();
    if (original) Object.defineProperty(document, 'execCommand', original);
    else Reflect.deleteProperty(document, 'execCommand');
  }
});
