import { tick } from 'svelte';

type HostPresentation = { type: 'live' } | { type: 'background' } | { type: 'synchronizing' };

let host = $state.raw<HostPresentation>({ type: 'live' });
let pageHidden = $state(false);

/** Separate rendering motion from the lifetime of a streaming turn. */
export const conversationPresentation = {
  get motion(): 'instant' | 'live' {
    return pageHidden || host.type !== 'live' ? 'instant' : 'live';
  },
  install(doc: Document) {
    const updateVisibility = () => { pageHidden = doc.hidden; };
    updateVisibility();
    doc.addEventListener('visibilitychange', updateVisibility);
    return () => doc.removeEventListener('visibilitychange', updateVisibility);
  },
  background() {
    host = { type: 'background' };
  },
  async resume(reconcile: () => Promise<void>) {
    const current: HostPresentation = { type: 'synchronizing' };
    host = current;
    try {
      await reconcile();
    } finally {
      // 让已同步的正文成为静态基线；较早的核对不能解除后来一次后台状态。
      await tick();
      if (host === current) host = { type: 'live' };
    }
  },
};
