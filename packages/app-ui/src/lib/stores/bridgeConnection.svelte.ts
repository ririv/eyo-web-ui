export const BridgeConnectionPhase = {
  WaitingForHostBridge: 'waiting_for_host_bridge',
  WaitingForWsAddress: 'waiting_for_ws_address',
  ConnectingWs: 'connecting_ws',
  InitializingBackend: 'initializing_backend',
  WaitingForInitialState: 'waiting_for_initial_state',
  Ready: 'ready',
  Disconnected: 'disconnected',
  EmbeddedBackendStartupFailed: 'embedded_backend_startup_failed',
  EmbeddedBackendDisconnected: 'embedded_backend_disconnected',
} as const;

export type BridgeConnectionPhase =
  (typeof BridgeConnectionPhase)[keyof typeof BridgeConnectionPhase];

class BridgeConnectionStore {
  phase: BridgeConnectionPhase = $state(BridgeConnectionPhase.WaitingForHostBridge);

  setPhase(phase: BridgeConnectionPhase) {
    this.phase = phase;
  }
}

export const bridgeConnection = new BridgeConnectionStore();
