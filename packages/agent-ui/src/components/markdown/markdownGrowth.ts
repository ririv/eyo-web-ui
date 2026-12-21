import { animateInsertedHeight } from '../conversation/chatInsertionMotion.js';

export type MarkdownStreamFrame = Readonly<{
  itemKey: string;
  content: string;
  streaming: boolean;
}>;

export function isMarkdownStreamAppend(
  previous: MarkdownStreamFrame | undefined,
  next: MarkdownStreamFrame | undefined,
) {
  return Boolean(
    previous && next &&
    previous.itemKey === next.itemKey &&
    previous.streaming &&
    next.content.length > previous.content.length &&
    next.content.startsWith(previous.content),
  );
}

export function createMarkdownGrowth() {
  let growth: Animation | undefined;

  function cancel() {
    growth?.cancel();
    growth = undefined;
  }

  function beforeAppend(viewport: HTMLElement, content: HTMLElement) {
    const previousHeight = content.getBoundingClientRect().height;
    // 连续换行从当前可见高度接着长，不跳回上次换行时的起点。
    const from = viewport.getBoundingClientRect().height;
    return () => {
      const to = content.getBoundingClientRect().height;
      // 同一行继续增加文字不改高度，也不重启还在播放的动画。
      if (to === previousHeight) return;
      cancel();
      if (to < previousHeight || to <= from) return;

      const animation = animateInsertedHeight(viewport, from, to);
      growth = animation;
      animation.onfinish = () => {
        if (growth === animation) growth = undefined;
      };
    };
  }

  return { beforeAppend, cancel };
}
