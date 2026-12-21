import { safeParse } from './util';
import { BridgeConnectionPhase, bridgeConnection } from '../stores/bridgeConnection.svelte';
import { safeErrorKind } from '@ririv/shared-kit';

type BridgeConfigMessage = {
  type: 'bridge_config';
  payload: { wsUrl: string; wsToken?: string };
};
type BridgeReadyMessage = { type: 'ready' };

export type TransportCallbacks = {
  onMessage: (message: unknown, reply: (payload: string) => void) => void;
  onPortReady: () => void;
  onWsOpen: () => void;
  onWsClose: () => void;
  isDesktop: () => boolean;
};

export class TransportManager {
  private activePort: MessagePort | null = null;
  private pendingCalls: string[] = [];
  private pendingPlatformCalls: string[] = [];
  private ws: WebSocket | null = null;
  private wsPendingCalls: string[] = [];

  constructor(private readonly callbacks: TransportCallbacks) {}

  get hasPlatformPort(): boolean {
    return this.activePort !== null;
  }

  sendRaw(payload: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(payload);
      return;
    }
    if (this.activePort) {
      this.activePort.postMessage(payload);
      return;
    }
    this.pendingCalls.push(payload);
  }

  sendPort(payload: string) {
    if (!this.activePort) {
      throw new Error('Desktop platform bridge is not ready.');
    }
    this.activePort.postMessage(payload);
  }

  sendPlatformRpc(payload: string) {
    // Android 冷启动会先读取平台工具目录。只等平台端口，不能借道后端 WebSocket。
    if (!this.activePort && !this.callbacks.isDesktop()) {
      this.pendingPlatformCalls.push(payload);
      return;
    }
    this.sendPort(payload);
  }

  sendBackendPort(payload: string) {
    if (bridgeConnection.phase === BridgeConnectionPhase.EmbeddedBackendDisconnected) {
      throw new Error('Embedded backend connection is closed.');
    }
    this.sendRaw(payload);
  }

  // 交互回复不能离线排队：请求 ID 属于当前服务端连接，不在重连后自动重放授权。
  sendInteractionResponse(payload: string) {
    if (this.callbacks.isDesktop() || this.ws !== null) {
      this.sendWsNow(payload);
      return;
    }
    if (bridgeConnection.phase === BridgeConnectionPhase.EmbeddedBackendDisconnected) {
      throw new Error('Embedded backend connection is closed.');
    }
    if (!this.activePort) {
      throw new Error('Backend port is not ready for an interaction response.');
    }
    this.activePort.postMessage(payload);
  }

  sendWsNow(payload: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Backend connection is not ready.');
    }
    this.ws.send(payload);
  }

  sendWs(payload: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(payload);
      return;
    }
    this.wsPendingCalls.push(payload);
    console.warn('[Bridge] WS not ready, queued call.');
  }

  setBridgeConfig(config: { wsUrl: string; wsToken?: string }) {
    this.connectWs(config);
  }

  setPort(nextPort: MessagePort) {
    console.info('[Bridge] setPort');
    if (this.activePort === nextPort) return;
    if (this.activePort) {
      this.activePort.onmessage = null;
      this.activePort.close();
    }
    this.activePort = nextPort;

    nextPort.onmessage = (event) => {
      // 替换端口前已经排队的回调也不能更新当前连接。
      if (this.activePort !== nextPort) return;
      const payload = typeof event.data === 'string' ? safeParse(event.data) : event.data;
      const message: unknown = payload;

      if (!message || typeof message !== 'object') return;

      if (this.isBridgeConfigMessage(message)) {
        // wsUrl 可能自带认证参数；日志只记录配置到达，不输出地址。
        console.info('[Bridge] received bridge_config');
        bridgeConnection.setPhase(BridgeConnectionPhase.ConnectingWs);
        this.setBridgeConfig(message.payload);
        return;
      }

      this.callbacks.onMessage(message, (reply) => {
        if (this.activePort === nextPort &&
            bridgeConnection.phase !== BridgeConnectionPhase.EmbeddedBackendDisconnected) {
          nextPort.postMessage(reply);
        }
      });
    };

    nextPort.start();
    for (const payload of this.pendingPlatformCalls.splice(0)) nextPort.postMessage(payload);
    console.info('[Bridge] port started');

    if (this.callbacks.isDesktop()) {
      console.info('[Bridge] Desktop mode: waiting for bridge_config via port...');
      bridgeConnection.setPhase(BridgeConnectionPhase.WaitingForWsAddress);
      this.sendBridgeReady(nextPort);
      return;
    }

    this.flushPendingCallsToPort();
    bridgeConnection.setPhase(BridgeConnectionPhase.InitializingBackend);
    this.callbacks.onPortReady();
  }

  private connectWs(config: { wsUrl: string; wsToken?: string }) {
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const url = config.wsToken
      ? `${config.wsUrl}?token=${encodeURIComponent(config.wsToken)}`
      : config.wsUrl;

    const socket = new WebSocket(url);
    this.ws = socket;

    socket.onopen = () => {
      if (this.ws !== socket) return;
      console.info('[Bridge] WS open');
      this.wsPendingCalls.forEach((payload) => this.ws?.send(payload));
      this.wsPendingCalls = [];
      this.flushPendingCallsToWs();
      bridgeConnection.setPhase(BridgeConnectionPhase.InitializingBackend);
      this.callbacks.onWsOpen();
    };

    socket.onmessage = (event) => {
      if (this.ws !== socket) return;
      const payload = typeof event.data === 'string' ? safeParse(event.data) : event.data;
      const message: unknown = payload;
      if (!message || typeof message !== 'object') return;
      this.callbacks.onMessage(message, (reply) => {
        if (this.ws === socket && socket.readyState === WebSocket.OPEN) socket.send(reply);
      });
    };

    socket.onerror = () => {
      if (this.ws !== socket) return;
      // Event.target 可引用带 token 的 WebSocket URL，不把事件对象交给控制台。
      console.error('[Bridge] WS error');
    };

    socket.onclose = (event) => {
      if (this.ws !== socket) return;
      console.warn(`[Bridge] WS closed: code=${event.code}, wasClean=${event.wasClean}`);
      this.ws = null;
      bridgeConnection.setPhase(BridgeConnectionPhase.Disconnected);
      this.callbacks.onWsClose();
    };
  }

  private flushPendingCallsToWs() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.pendingCalls.length === 0) return;
    console.info(`[Bridge] WS open, flushing ${this.pendingCalls.length} pending calls`);
    this.pendingCalls.forEach((payload) => this.ws?.send(payload));
    this.pendingCalls = [];
  }

  private flushPendingCallsToPort() {
    if (!this.activePort || this.pendingCalls.length === 0) return;
    this.pendingCalls.forEach((payload) => this.activePort?.postMessage(payload));
    this.pendingCalls = [];
  }

  private isBridgeConfigMessage(message: object): message is BridgeConfigMessage {
    if (!('type' in message)) return false;
    if ((message as { type?: string }).type !== 'bridge_config') return false;
    return 'payload' in message;
  }

  private sendBridgeReady(port: MessagePort) {
    const message: BridgeReadyMessage = { type: 'ready' };
    try {
      port.postMessage(message);
      console.info('[Bridge] sent ready via port');
    } catch (error) {
      console.error('[Bridge] failed to send ready via port', safeErrorKind(error));
    }
  }
}
