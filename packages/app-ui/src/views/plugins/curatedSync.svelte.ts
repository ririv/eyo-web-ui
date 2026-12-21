import type { CuratedSync, pluginMarketplace } from '$lib/plugins/pluginMarketplace';

type Status = CuratedSync['type'] | 'unavailable';

export function curatedSync(api: ReturnType<typeof pluginMarketplace>, onReady: () => void) {
  let phase = $state<Status>('idle');
  let observers = 0;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const active = () => phase === 'checking' || phase === 'downloading' || phase === 'updating';

  function schedule() {
    clearTimeout(timer);
    if (observers && active()) timer = setTimeout(() => void check(false), 700);
  }

  async function check(retry: boolean) {
    const request = ++generation;
    clearTimeout(timer);
    phase = retry ? 'checking' : phase;
    try {
      const result = await (retry ? api.retrySync() : api.syncStatus());
      if (request !== generation) return;
      phase = result.type;
      if (phase === 'ready') onReady();
      else schedule();
    } catch {
      if (request === generation) phase = 'unavailable';
    }
  }

  return {
    get phase() { return phase; },
    get active() { return active(); },
    observe() {
      if (++observers === 1) schedule();
      return () => {
        if (--observers === 0) {
          clearTimeout(timer);
          generation++;
        }
      };
    },
    async sources() {
      // 只接受最新的状态快照；分页、切页或重试前发出的旧请求不能覆盖新状态。
      const request = ++generation;
      clearTimeout(timer);
      try {
        const result = await api.sources();
        if (request === generation) phase = result.curatedSync.type;
        return result;
      } finally {
        if (request === generation) schedule();
      }
    },
    retry() {
      if (phase === 'failed' || phase === 'unavailable') void check(phase === 'failed');
    },
  };
}
