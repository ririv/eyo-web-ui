export type ServerRetrySignal = {
  type: 'turnRetry';
  threadId: string;
  turnId: string;
  message: string;
};

class ServerRetryStore {
  signal = $state<ServerRetrySignal | null>(null);

  setTurnRetry(signal: Omit<ServerRetrySignal, 'type'>) {
    this.signal = { type: 'turnRetry', ...signal };
  }

  clearTurn(threadId: string, turnId: string) {
    if (this.signal?.threadId === threadId && this.signal.turnId === turnId) {
      this.signal = null;
    }
  }

  clear() {
    this.signal = null;
  }
}

export const serverRetryStore = new ServerRetryStore();
