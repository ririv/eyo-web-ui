import type { SystemTextSelectionToolbar } from '@ririv/agent-ui';
import { callNativeUiHost } from '$lib/appServer/runtime/dispatcher';

export type IosSelectionMenu = {
  post(command: {
    action: 'show'; selectionId: string; text: string;
    bounds: { left: number; top: number; right: number; bottom: number };
    viewportWidth: number; copyLabel: string; quoteLabel: string | null; lookupLabel?: string;
  } | { action: 'hide'; selectionId: string }): void;
  onFinish(listener: (selectionId: string, result: 'dismissed' | 'quote' | 'lookup') => void): () => void;
};

function iosToolbar(menu: IosSelectionMenu): SystemTextSelectionToolbar {
  return {
    selectionPaint: 'range-rects',
    menuAnchor: 'range-and-handles',
    async show(selectionId, text, { left, top, right, bottom }, viewportWidth, quoteLabel, copyLabel, lookupLabel) {
      menu.post({ action: 'show', selectionId, text, bounds: { left, top, right, bottom },
        viewportWidth, copyLabel, quoteLabel, ...(lookupLabel ? { lookupLabel } : {}) });
    },
    async hide(selectionId) { menu.post({ action: 'hide', selectionId }); },
    onFinish(selectionId, finish) {
      return menu.onFinish((id, result) => { if (id === selectionId) finish(result); });
    },
  };
}

const iosMenu = typeof window === 'undefined' ? undefined : window.codexBridge?.textSelectionMenu;
const iosHost = iosMenu ? iosToolbar(iosMenu) : undefined;

export function getSystemTextSelectionToolbar(): SystemTextSelectionToolbar | undefined {
  if (iosHost) return iosHost;
  return systemTextSelectionToolbarHost.available ? systemTextSelectionToolbarHost : undefined;
}

export const TEXT_SELECTION_TOOLBAR_AVAILABLE = 'host/textSelectionToolbarAvailable';
export const TEXT_SELECTION_TOOLBAR_FINISHED = 'host/textSelectionToolbarFinished';
const METHOD = 'i-platform/textSelectionToolbar';

let available = $state(false);
type FinishListener = Parameters<SystemTextSelectionToolbar['onFinish']>[1];
const finishListeners = new Map<string, FinishListener>();

export function applySystemTextSelectionToolbarNotification(method: string, params: Record<string, unknown>) {
  if (method === TEXT_SELECTION_TOOLBAR_AVAILABLE) {
    available = true;
  } else if (method === TEXT_SELECTION_TOOLBAR_FINISHED) {
    const { selectionId, result } = params;
    if (typeof selectionId !== 'string' || (result !== 'dismissed' && result !== 'quote' && result !== 'lookup')) {
      throw new Error('系统文字工具栏结果无效');
    }
    finishListeners.get(selectionId)?.(result);
  }
}

export const systemTextSelectionToolbarHost: SystemTextSelectionToolbar & { readonly available: boolean } = {
  get available() { return available; },
  async show(selectionId, text, { left, top, right, bottom }, viewportWidth, quoteLabel, _copyLabel, lookupLabel) {
    await callNativeUiHost(METHOD, { action: 'show', selectionId, text, bounds: { left, top, right, bottom }, viewportWidth, quoteLabel, ...(lookupLabel ? { lookupLabel } : {}) });
  },
  async hide(selectionId) {
    await callNativeUiHost(METHOD, { action: 'hide', selectionId });
  },
  onFinish(selectionId, finish) {
    finishListeners.set(selectionId, finish);
    return () => { finishListeners.delete(selectionId); };
  },
};
