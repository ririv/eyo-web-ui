import { afterEach, describe, expect, it, vi } from 'vitest';
import { TransportManager } from './transport';
import { BridgeConnectionPhase, bridgeConnection } from '../stores/bridgeConnection.svelte';

vi.mock('../stores/bridgeConnection.svelte', () => ({
  BridgeConnectionPhase: {
    EmbeddedBackendDisconnected: 'embedded_backend_disconnected',
  },
  bridgeConnection: { phase: 'ready', setPhase: vi.fn() },
}));

class TestSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static latest: TestSocket;
  readyState = 0;
  send = vi.fn();
  onopen = () => {};
  onmessage = (_event: { data: string }) => {};
  onerror = (_event: unknown) => {};
  onclose = (_event: unknown) => {};
  constructor(_url: string) {
    TestSocket.latest = this;
  }
}
afterEach(() => {
  vi.unstubAllGlobals();
  bridgeConnection.phase = BridgeConnectionPhase.Ready;
});

function createTransport(desktop: boolean) {
  return new TransportManager({
    onMessage: vi.fn(),
    onPortReady: vi.fn(),
    onWsOpen: vi.fn(),
    onWsClose: vi.fn(),
    isDesktop: () => desktop,
  });
}

describe('交互回复不离线排队', () => {
  it('Android 冷启动的平台请求只在平台端口到达后发送', () => {
    const transport = createTransport(false);
    transport.sendPlatformRpc('i-platform/phoneControl/status');
    const port = { start: vi.fn(), postMessage: vi.fn() };
    transport.setPort(port as unknown as MessagePort);
    expect(port.postMessage).toHaveBeenCalledExactlyOnceWith('i-platform/phoneControl/status');
  });
  it('内嵌服务断开时阻止后端请求和授权回复，但保留平台操作通道', () => {
    const transport = createTransport(false);
    const port = { start: vi.fn(), postMessage: vi.fn() };
    transport.setPort(port as unknown as MessagePort);
    bridgeConnection.phase = BridgeConnectionPhase.EmbeddedBackendDisconnected;

    expect(() => transport.sendBackendPort('thread/read')).toThrow('Embedded backend');
    expect(() => transport.sendInteractionResponse('approval')).toThrow('Embedded backend');
    transport.sendPort('i-platform/phoneControl/status');
    expect(port.postMessage).toHaveBeenCalledExactlyOnceWith('i-platform/phoneControl/status');
  });
  it('旧 WebSocket 的迟到消息和关闭事件不能覆盖新连接', () => {
    vi.stubGlobal('WebSocket', TestSocket);
    const onMessage = vi.fn();
    const onWsOpen = vi.fn();
    const onWsClose = vi.fn();
    const transport = new TransportManager({
      onMessage,
      onWsOpen,
      onWsClose,
      onPortReady: vi.fn(),
      isDesktop: () => true,
    });
    transport.setBridgeConfig({ wsUrl: 'ws://test' });
    const old = TestSocket.latest;
    old.readyState = 3;
    transport.setBridgeConfig({ wsUrl: 'ws://test' });
    const current = TestSocket.latest;
    current.readyState = TestSocket.OPEN;
    current.onopen();
    old.onmessage({ data: '{"id":1,"result":"old"}' });
    old.onclose({ code: 1006 });
    old.onopen();
    expect(onMessage).not.toHaveBeenCalled();
    expect(onWsClose).not.toHaveBeenCalled();
    expect(onWsOpen).toHaveBeenCalledOnce();
    current.onmessage({ data: '{"id":2,"result":"current"}' });
    expect(onMessage).toHaveBeenCalledExactlyOnceWith(
      { id: 2, result: 'current' }, expect.any(Function),
    );
    transport.sendInteractionResponse('approval');
    expect(current.send).toHaveBeenCalledExactlyOnceWith('approval');
  });

  it('替换 MessagePort 后关闭旧端口并忽略已经排队的旧回调', () => {
    const onMessage = vi.fn();
    const transport = new TransportManager({
      onMessage,
      onWsOpen: vi.fn(),
      onWsClose: vi.fn(),
      onPortReady: vi.fn(),
      isDesktop: () => false,
    });
    const makePort = () => ({
      start: vi.fn(),
      close: vi.fn(),
      postMessage: vi.fn(),
      onmessage: null as null | ((event: { data: object }) => void),
    });
    const old = makePort();
    const current = makePort();
    transport.setPort(old as unknown as MessagePort);
    const queued = old.onmessage!;
    queued({ data: { id: 0, method: 'ext/appUiTools/call' } });
    const replyToOldPort = onMessage.mock.calls[0][1] as (payload: string) => void;
    onMessage.mockClear();
    transport.setPort(current as unknown as MessagePort);
    expect(old.close).toHaveBeenCalledOnce();
    expect(old.onmessage).toBeNull();
    queued({ data: { id: 1 } });
    expect(onMessage).not.toHaveBeenCalled();
    current.onmessage!({ data: { id: 2 } });
    expect(onMessage).toHaveBeenCalledExactlyOnceWith({ id: 2 }, expect.any(Function));
    replyToOldPort('旧工具回执');
    expect(old.postMessage).not.toHaveBeenCalled();
    expect(current.postMessage).not.toHaveBeenCalled();
  });
  it('连接配置日志不包含地址中的认证参数', () => {
    vi.stubGlobal('WebSocket', TestSocket);
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const transport = createTransport(true);
    const port = {
      start: vi.fn(),
      close: vi.fn(),
      onmessage: null as null | ((event: { data: object }) => void),
    };
    transport.setPort(port as unknown as MessagePort);
    port.onmessage!({
      data: {
        type: 'bridge_config',
        payload: { wsUrl: 'ws://localhost:5000/?token=private-token' },
      },
    });

    expect(info.mock.calls.flat().join(' ')).not.toContain('private-token');
    info.mockRestore();
  });
  it('连接异常和关闭日志不输出 WebSocket 事件或服务端原因', () => {
    vi.stubGlobal('WebSocket', TestSocket);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const transport = createTransport(true);
    transport.setBridgeConfig({ wsUrl: 'ws://localhost:5000', wsToken: 'private-token' });
    const socket = TestSocket.latest;
    socket.onerror({
      target: { url: 'ws://localhost:5000?token=private-token' },
    });
    socket.onclose({ code: 1006, reason: 'private-reason', wasClean: false });

    expect(error.mock.calls.flat().join(' ')).not.toContain('private-token');
    expect(warning.mock.calls.flat().join(' ')).not.toContain('private-reason');
    error.mockRestore();
    warning.mockRestore();
  });
  it('桌面断线不借用平台端口，重连不补发旧回复，用户可显式重试', () => {
    vi.stubGlobal('WebSocket', TestSocket);
    const transport = createTransport(true);
    const port = { start: vi.fn(), postMessage: vi.fn() };
    transport.setPort(port as unknown as MessagePort);
    port.postMessage.mockClear();
    expect(() => transport.sendInteractionResponse('approval')).toThrow();
    expect(port.postMessage).not.toHaveBeenCalled();
    transport.setBridgeConfig({ wsUrl: 'ws://test' });
    expect(() => transport.sendInteractionResponse('approval')).toThrow();
    const socket = TestSocket.latest;
    socket.readyState = TestSocket.OPEN;
    socket.onopen();
    expect(socket.send).not.toHaveBeenCalled();
    transport.sendInteractionResponse('approval');
    expect(socket.send).toHaveBeenCalledExactlyOnceWith('approval');
    socket.onclose({ code: 1006 });
    expect(() => transport.sendInteractionResponse('another')).toThrow();
    expect(port.postMessage).not.toHaveBeenCalled();
  });

  it('移动端无端口时报错，有端口时直接发送，底层异常向调用者传播', () => {
    const transport = createTransport(false);
    expect(() => transport.sendInteractionResponse('answer')).toThrow();
    const port = { start: vi.fn(), postMessage: vi.fn() };
    transport.setPort(port as unknown as MessagePort);
    expect(port.postMessage).not.toHaveBeenCalled();
    transport.sendInteractionResponse('answer');
    expect(port.postMessage).toHaveBeenCalledExactlyOnceWith('answer');
    port.postMessage.mockImplementation(() => {
      throw new Error('closed');
    });
    expect(() => transport.sendInteractionResponse('answer')).toThrow('closed');
  });
});
