import { getContext, setContext } from 'svelte';

export const ACTION_MENU_VIEWPORT = Symbol.for('shared-kit-svelte.action-menu-viewport');

type ActionMenuViewportSource = {
  read: () => { top: number; height: number };
  subscribe: (onChange: () => void) => () => void;
};

const browserViewport: ActionMenuViewportSource = {
  read() {
    const visual = window.visualViewport;
    return visual ? { top: visual.offsetTop, height: visual.height } : { top: 0, height: window.innerHeight };
  },
  subscribe(onChange) {
    const visual = window.visualViewport;
    visual?.addEventListener('resize', onChange);
    visual?.addEventListener('scroll', onChange);
    return () => {
      visual?.removeEventListener('resize', onChange);
      visual?.removeEventListener('scroll', onChange);
    };
  },
};

/** 宿主可提供与布局一致的可用视口，组件不需要知道键盘或平台协议。 */
export function provideActionMenuViewport(source: ActionMenuViewportSource): void {
  setContext(ACTION_MENU_VIEWPORT, source);
}

export function useActionMenuViewport(): ActionMenuViewportSource {
  return getContext<ActionMenuViewportSource | undefined>(ACTION_MENU_VIEWPORT) ?? browserViewport;
}
