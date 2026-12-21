import { callNativeUiHost } from '$lib/appServer/runtime/dispatcher';

export type EditorMention = {
  start: number;
  end: number;
  data: {
    mentionType: 'skill' | 'file';
    name: string;
    path: string;
    label: string;
    displayName: string;
    iconSrc?: string | null;
    brandColor?: string | null;
  };
};
export type EditorContent = { text: string; mentions: EditorMention[] };
export type NativeEditorSnapshot = {
  type: 'snapshot';
  editorId: string;
  revision: number;
  content: EditorContent;
  selectionStart: number;
  selectionEnd: number;
  height: number;
  focused: boolean;
};
type NativeEditorEvent =
  | NativeEditorSnapshot
  | { type: 'action'; editorId: string; actionId: string };
export type NativeEditorMutation =
  | { action: 'replace'; content: EditorContent; focus: boolean }
  | { action: 'appendTextBlock'; text: string }
  | { action: 'insert'; start: number; end: number; data: EditorMention['data'] };

export type NativeMenuMeter = {
  usedPercent: number;
  tone: 'accent' | 'warning' | 'critical';
};

export type NativeControl = {
  id: string;
  label: string;
  icon?:
    | 'plus'
    | 'send'
    | 'circle-alert'
    | 'stop'
    | 'play'
    | 'close'
    | 'check'
    | 'folder'
    | 'steer'
    | 'context'
    | 'plan'
    | 'device';
  section?: 'toolbar' | 'top' | 'suggestion';
  showLabel?: boolean;
  enabled?: boolean;
  selected?: boolean;
} & (
  | { type: 'action'; run: () => unknown; keepMenu?: boolean }
  | { type: 'menu'; items: NativeControl[]; onOpen?: () => unknown; onClose?: () => void }
  | { type: 'info'; meter?: NativeMenuMeter }
);
export type NativeControlPublisher = (control: NativeControl) => void;
export type NativeComposerPresentation = {
  variant: 'main' | 'compact';
  shape: 'card' | 'embedded';
  busy: boolean;
  controls: NativeControl[];
  primary: { empty: NativeControl | null; filled: NativeControl; secondary: NativeControl | null };
};

export function nativeControlActions(presentation: NativeComposerPresentation) {
  const actions = new Map<string, () => unknown>();
  function collect(item: NativeControl) {
    if (item.type === 'action') actions.set(item.id, item.run);
    else if (item.type === 'menu') {
      if (item.onOpen) actions.set(`open:${item.id}`, item.onOpen);
      if (item.onClose) actions.set(`dismiss:${item.id}`, item.onClose);
      item.items.forEach(collect);
    }
  }
  presentation.controls.forEach(collect);
  for (const item of Object.values(presentation.primary)) if (item) collect(item);
  return actions;
}

/** 只序列化视觉投影；函数不能越过桥接边界，更不向原生传递可执行代码。 */
export function serializeNativePresentation(presentation: NativeComposerPresentation) {
  return JSON.parse(
    JSON.stringify(presentation, (_key, value) =>
      typeof value === 'function' ? undefined : value,
    ),
  ) as Record<string, unknown>;
}

type NativeEditorAction =
  | {
      action: 'open';
      editorId: string;
      document: string;
      placeholder: string;
      label: string;
      presentation: Record<string, unknown>;
    }
  | {
      action: 'configure';
      editorId: string;
      placeholder: string;
      label: string;
      presentation: Record<string, unknown>;
    }
  | { action: 'read' | 'begin' | 'close' | 'focus'; editorId: string }
  | ({ editorId: string } & NativeEditorMutation)
  | { action: 'finish'; submissionId: number; accepted: boolean };

const subscribers = new Map<string, (event: NativeEditorEvent) => void>();
export const nativeEditorHost = $state({
  available: false,
  floatingChat: false,
  webOverlayDepth: 0,
  debugPanelOpen: false,
  mainChatCovered: false,
});
export function applyNativeEditorNotification(method: string, params: Record<string, unknown>) {
  if (method === 'host/nativeEditorAvailable') {
    if (typeof params.available !== 'boolean') throw new Error('原生输入栏能力通知无效');
    if (typeof params.floatingChat !== 'boolean') throw new Error('原生浮窗能力通知无效');
    nativeEditorHost.available = params.available;
    nativeEditorHost.floatingChat = params.floatingChat;
    return;
  }
  if (typeof params.editorId !== 'string') throw new Error('原生输入栏通知缺少实例标识');
  subscribers.get(params.editorId)?.(params as NativeEditorEvent);
}
export function subscribeNativeEditor(id: string, listener: (event: NativeEditorEvent) => void) {
  subscribers.set(id, listener);
  return () => {
    subscribers.delete(id);
  };
}
export function editorRpc<T>(params: NativeEditorAction) {
  return callNativeUiHost<T>('i-platform/editor', params);
}
