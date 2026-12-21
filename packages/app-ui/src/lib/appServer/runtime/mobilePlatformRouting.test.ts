// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { BridgeClient } from '$lib/appServer';
import { pickComposerAttachments } from '$lib/bridge/composerAttachments';
import { isMobileWebView, transport, transportManager } from './dispatcher';

afterEach(() => vi.unstubAllGlobals());

it('Android WebView 连到远程后端时，附件 RPC 仍经本机端口往返', async () => {
  class RemoteSocket {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static latest: RemoteSocket;
    readyState = RemoteSocket.CONNECTING;
    send = vi.fn();
    onopen!: () => void;
    constructor(_url: string) {
      RemoteSocket.latest = this;
    }
  }
  vi.stubGlobal('WebSocket', RemoteSocket);
  const port = {
    start: vi.fn(),
    postMessage: vi.fn<(payload: string) => void>(),
    onmessage: null as ((event: Pick<MessageEvent, 'data'>) => void) | null,
  };
  expect(isMobileWebView()).toBe(false);
  transportManager.setPort(port as unknown as MessagePort);
  expect(isMobileWebView()).toBe(true);
  transportManager.setBridgeConfig({ wsUrl: 'ws://example.invalid' });
  const socket = RemoteSocket.latest;
  socket.readyState = RemoteSocket.OPEN;
  socket.onopen();

  const file = { type: 'file', name: '报告.pdf', path: '/storage/emulated/0/Documents/报告.pdf' };
  const bridge: Pick<BridgeClient, 'rpc'> = { rpc: (method, params) => transport.callV2(method, params) };
  const input = document.createElement('input');
  const click = vi.spyOn(input, 'click');
  const onError = vi.fn();
  const pending = pickComposerAttachments(bridge as BridgeClient, 'file', input, onError);
  expect(port.postMessage).toHaveBeenCalledOnce();
  const request = JSON.parse(port.postMessage.mock.calls[0][0]);
  expect(request).toEqual({
    jsonrpc: '2.0', id: expect.any(Number),
    method: 'i-platform/pickComposerAttachments', params: { source: 'file' },
  });
  const result = { type: 'picked', attachments: [file] };
  port.onmessage!({ data: JSON.stringify({ jsonrpc: '2.0', id: request.id, result }) });
  await expect(pending).resolves.toEqual([file]);
  expect(click).not.toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
  expect(socket.send).not.toHaveBeenCalled();
});
