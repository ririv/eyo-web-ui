let state = $state<'idle' | 'requested'>('idle');

export const mockSidebarDragGuide = {
  get requested() {
    return state === 'requested';
  },
  request() {
    state = 'requested';
  },
  consume() {
    state = 'idle';
  },
};
