type PendingSelection = { complete: (path: string | null) => void };

/** Simulates a single native folder request; only selection or cancellation returns a result. */
export function createMockSystemDirectoryPicker() {
  let pending = $state.raw<PendingSelection | null>(null);

  async function request(): Promise<string | null> {
    if (pending !== null) throw new Error('Mock 系统目录选择尚未完成');
    const { promise, resolve } = Promise.withResolvers<string | null>();
    pending = { complete: resolve };
    return promise;
  }

  function finish(path: string | null) {
    if (!pending) return;
    const { complete } = pending;
    pending = null;
    complete(path);
  }

  return {
    get pending() { return pending !== null; },
    request,
    finish,
  };
}

export type MockSystemDirectoryPicker = ReturnType<typeof createMockSystemDirectoryPicker>;
