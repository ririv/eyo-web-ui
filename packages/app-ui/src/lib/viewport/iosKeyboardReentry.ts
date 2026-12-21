import { localDeviceKind } from '$lib/components/execution/localDeviceKind';
import type { DockedKeyboardTransition } from './iosKeyboardMotion';

type Dock = Extract<DockedKeyboardTransition, { type: 'docked' }>;
type Sample = { editor: WeakRef<Element>; width: number; target: Dock; lead: number };
type State =
  | { type: 'idle' }
  | { type: 'focused'; editor: Element; at: number; prior: Dock | null }
  | { type: 'open'; sample: Sample; firstEnd: number; mode: 'normal' | 'staged' }
  | { type: 'ready'; sample: Sample };

export function sameKeyboardGeometry(a: DockedKeyboardTransition, b: DockedKeyboardTransition) {
  return a.type === b.type && a.height === b.height && a.unoccludedHeight === b.unoccludedHeight
    && a.bottomSafeArea === b.bottomSafeArea;
}

/** 只复用同一个输入栏在同一窗口内实测的分段进场。 */
export function observeIosKeyboardReentry(shell: HTMLElement, actions: {
  onInputModeChange: (reset: () => void) => () => void;
  enabled(): boolean;
  prepare(target: Dock, startsAt: number): void;
  discard(): void;
}) {
  let state: State = { type: 'idle' };
  const doc = shell.ownerDocument;
  function reset() {
    state = { type: 'idle' };
    actions.discard();
  }
  function focus(event: FocusEvent) {
    const editor = event.target;
    if (!(editor instanceof Element) || !editor.matches('[contenteditable="true"]')
      || !editor.closest('[data-keyboard-shift="bottom"]') || !actions.enabled()
      || localDeviceKind('ios', { width: screen.width, height: screen.height, coarsePointer: true }) !== 'phone') {
      return reset();
    }
    const at = performance.now();
    const sample = state.type === 'ready' ? state.sample : undefined;
    const { width, height } = shell.getBoundingClientRect();
    const reuse = sample && sample.editor.deref() === editor && sample.width === width
      && height === sample.target.unoccludedHeight && height > width;
    state = { type: 'focused', editor, at, prior: reuse ? sample.target : null };
    if (reuse) actions.prepare(sample.target, at + sample.lead);
  }
  function blur() {
    // 已停靠时失焦通常早于收起通知，等实际收起后才允许再次使用。
    if (state.type === 'focused') reset();
  }
  // 切回第三方输入法时，即使键盘外框没变也可能多一层圆角区域。
  // 清除分段记录即可，已经停靠的布局继续由真实的键盘通知管理。
  const unsubscribe = actions.onInputModeChange(reset);
  shell.addEventListener('focus', focus, true);
  shell.addEventListener('blur', blur, true);
  doc.addEventListener('visibilitychange', reset);
  return {
    accept(target: DockedKeyboardTransition, now: number) {
      if (target.type === 'dismissed') {
        state = state.type === 'open' && state.mode === 'staged'
          ? { type: 'ready', sample: state.sample } : { type: 'idle' };
      } else if (state.type === 'focused') {
        const lead = now - state.at;
        if (lead <= 0 || lead >= target.durationMs || doc.activeElement !== state.editor) return reset();
        const sample = { editor: new WeakRef(state.editor), width: shell.getBoundingClientRect().width, target, lead };
        // 收起期间也可能换了输入法。新终点不能继承上一轮的分段标记。
        const reuse = state.prior?.keyboardTop === target.keyboardTop && sameKeyboardGeometry(state.prior, target);
        const mode = reuse ? 'staged' : 'normal';
        state = { type: 'open', sample, mode, firstEnd: now + target.durationMs };
      } else if (state.type === 'open') {
        const previous = state.sample.target;
        if (previous.keyboardTop === target.keyboardTop && sameKeyboardGeometry(previous, target)) return;
        // 搜狗首开可用高度 755 → 539 → 471。只用首次进场时间窗内的真实上沿判断分段；
        // 历史栏补发只更新布局终点，不能把一次报高升级为分段。
        if (now >= state.firstEnd || target.keyboardTop > previous.keyboardTop
          || target.unoccludedHeight !== previous.unoccludedHeight
          || target.bottomSafeArea !== previous.bottomSafeArea) return reset();
        if (target.keyboardTop < previous.keyboardTop) state.mode = 'staged';
        state.sample.target = { ...target, durationMs: state.sample.target.durationMs };
      } else reset();
    },
    dispose() {
      unsubscribe();
      reset();
      shell.removeEventListener('focus', focus, true);
      shell.removeEventListener('blur', blur, true);
      doc.removeEventListener('visibilitychange', reset);
    },
  };
}
