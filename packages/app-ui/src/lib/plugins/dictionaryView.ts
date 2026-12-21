import type { UiDispose, UiRenderer } from '@ririv/app-plugin-runtime';

/** Keep the same reader and scrollport when its presentation moves to the dock. */
export function createDictionaryView(mountView: (container: HTMLElement) => UiDispose) {
  let view: { scrollport: HTMLElement; detachView: UiDispose; scrollTop: number } | null = null;

  const renderer: UiRenderer<unknown> = {
    mount(target) {
      if (!view) {
        const scrollport = document.createElement('div');
        scrollport.className = 'min-h-0 w-full overflow-y-auto overscroll-contain';
        view = { scrollport, detachView: mountView(scrollport), scrollTop: 0 };
      }
      const frame = document.createElement('div');
      frame.className = 'flex h-full min-h-0 w-full flex-col';
      const active = view;
      if (active.scrollport.isConnected) active.scrollTop = active.scrollport.scrollTop;
      target.append(frame);
      frame.append(active.scrollport);
      active.scrollport.scrollTop = active.scrollTop;

      return () => {
        if (active.scrollport.parentElement === frame) {
          active.scrollTop = active.scrollport.scrollTop;
          active.scrollport.remove();
        }
        frame.remove();
      };
    },
  };

  function dispose() {
    if (!view) return;
    const active = view;
    view = null;
    active.scrollport.remove();
    void active.detachView();
  }

  return { renderer, dispose };
}
