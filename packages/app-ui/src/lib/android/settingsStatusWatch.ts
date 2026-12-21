export type StatusRefresh = 'initial' | 'resume' | 'tick';

type Listener = (reason: StatusRefresh) => void;
const listeners = new Set<Listener>();
let timer: number | undefined;

function syncTimer() {
  if (document.hidden || !listeners.size) {
    window.clearInterval(timer);
    timer = undefined;
  } else if (timer === undefined) {
    timer = window.setInterval(() => {
      for (const notify of listeners) notify('tick');
    }, 1500);
  }
}

function onVisibilityChange() {
  syncTimer();
  if (!document.hidden) {
    for (const notify of listeners) notify('resume');
  }
}

/** 设置页共用一个前台时钟；慢查询只跳过自己的节拍，不阻塞其它项。 */
export function watchSettingsStatus(refresh: (reason: StatusRefresh) => Promise<void>) {
  let running = false;
  let resumePending = false;
  const notify: Listener = (reason) => {
    if (document.hidden) return;
    if (running) {
      if (reason === 'resume') resumePending = true;
      return;
    }
    running = true;
    void refresh(reason).finally(() => {
      running = false;
      if (resumePending && listeners.has(notify)) {
        resumePending = false;
        notify('resume');
      }
    });
  };
  if (!listeners.size) document.addEventListener('visibilitychange', onVisibilityChange);
  listeners.add(notify);
  syncTimer();
  notify('initial');
  return () => {
    listeners.delete(notify);
    if (!listeners.size) document.removeEventListener('visibilitychange', onVisibilityChange);
    syncTimer();
  };
}
