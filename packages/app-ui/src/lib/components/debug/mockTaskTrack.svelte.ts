type SubagentVisibility = 'visible' | 'hidden';

let subagents = $state<SubagentVisibility>('visible');

export const mockTaskTrack = {
  get subagents() { return subagents; },
  showSubagents() { subagents = 'visible'; },
  toggleSubagents() {
    subagents = subagents === 'visible' ? 'hidden' : 'visible';
  },
};
