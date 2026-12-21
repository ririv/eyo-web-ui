import type { DragOptions } from '@ririv/shared-kit';
import { AGENT_EVENT_TRAILING_SLOT_WIDTH } from '../styles.js';

type Position = 'closed' | 'revealed';
type Reveal =
  | { type: Position | 'panel' }
  | { type: 'dragging'; from: Position; offset: number };

export function createToolArgumentsTouchReveal() {
  let state = $state<Reveal>({ type: 'closed' });
  const offset = $derived(
    state.type === 'closed' ? 0
      : state.type === 'dragging' ? state.offset
        : AGENT_EVENT_TRAILING_SLOT_WIDTH,
  );

  function offsetFrom(from: Position, deltaX: number) {
    const start = from === 'revealed' ? AGENT_EVENT_TRAILING_SLOT_WIDTH : 0;
    return Math.min(AGENT_EVENT_TRAILING_SLOT_WIDTH, Math.max(0, start - deltaX));
  }

  const gesture: DragOptions = {
    axis: 'x',
    slop: 4,
    origin: 'press',
    touchScroll: 'claim-on-drag',
    pointerTypes: ['touch', 'pen'],
    canStart: ({ target }) => (state.type === 'closed' || state.type === 'revealed') &&
      target instanceof Element &&
      Boolean(target.closest('.chat-agent-event-row')) && !target.closest('.chat-agent-event-meta-badge'),
    canActivate: ({ deltaX }) => state.type === 'closed' ? deltaX < 0 : state.type === 'revealed' && deltaX > 0,
    onStart: () => {
      if (state.type === 'closed' || state.type === 'revealed') {
        state = { type: 'dragging', from: state.type, offset };
      }
    },
    onMove: ({ deltaX }) => {
      if (state.type === 'dragging') state.offset = offsetFrom(state.from, deltaX);
    },
    onEnd: ({ deltaX }) => {
      if (state.type === 'dragging') {
        state = { type: offsetFrom(state.from, deltaX) >= AGENT_EVENT_TRAILING_SLOT_WIDTH / 2 ? 'revealed' : 'closed' };
      }
    },
    onCancel: () => {
      if (state.type === 'dragging') state = { type: state.from };
    },
  };

  return {
    get phase() { return state.type; },
    get offset() { return offset; },
    gesture,
    dismiss() {
      if (state.type === 'revealed') state = { type: 'closed' };
    },
    setPanelActive(active: boolean) {
      if (active && state.type === 'revealed') state = { type: 'panel' };
      if (!active && state.type === 'panel') state = { type: 'closed' };
    },
  };
}
