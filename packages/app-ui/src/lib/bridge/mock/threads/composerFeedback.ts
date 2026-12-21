export type MockComposerFailure =
  | 'edit-queue' | 'continue' | 'interrupt' | 'lost-send-reply' | 'lost-send-not-found' | 'late-start-reply';

export function readMockComposerFailure(value: unknown): MockComposerFailure {
  switch (value) {
    case 'edit-queue':
    case 'continue':
    case 'interrupt':
    case 'lost-send-reply':
    case 'lost-send-not-found':
    case 'late-start-reply':
      return value;
    default:
      throw new Error('未知的输入栏失败场景');
  }
}

export class MockComposerFailures {
  private readonly pending = new Map<string, MockComposerFailure>();

  arm(threadId: string, failure: MockComposerFailure) {
    this.pending.set(threadId, failure);
  }

  takeSendReplyScenario(method: string, params?: Record<string, unknown>) {
    const threadId = params?.threadId;
    const input = params?.input;
    if (typeof threadId !== 'string' || method !== 'turn/start' ||
      !Array.isArray(input) || input.length === 0) return null;
    const scenario = this.pending.get(threadId);
    if (scenario !== 'lost-send-reply' && scenario !== 'lost-send-not-found' &&
      scenario !== 'late-start-reply') return null;
    this.pending.delete(threadId);
    return scenario;
  }

  beforeRpc(method: string, params?: Record<string, unknown>) {
    const threadId = params?.threadId;
    const input = params?.input;
    if (typeof threadId !== 'string') return;
    const failure = this.pending.get(threadId);
    const matches =
      (failure === 'edit-queue' && method === 'thread/queue/update') ||
      (failure === 'continue' && method === 'turn/start' &&
        Array.isArray(input) && input.length === 0) ||
      (failure === 'interrupt' && method === 'turn/interrupt');
    if (!matches) return;
    this.pending.delete(threadId);
    throw new Error(`模拟输入栏操作失败：${failure}`);
  }
}
