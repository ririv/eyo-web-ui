/** 只由 Mock 宿主和调试面板消费，不修改真实平台能力。 */
export const mockViewportUi = $state<{ mode: { type: 'preview' } | { type: 'unsupported' } }>({
  mode: { type: 'preview' },
});
