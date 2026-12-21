export * from './src/lib/styles/surfaces';
export * from './src/lib/styles/touch';
export { VIEWPORT_BREAKPOINTS, viewportMediaQuery } from './src/lib/styles/breakpoints';
export type { TaskPillKind, TaskPillPaint, TaskTrackAppearance, TaskTrackPaint } from './src/lib/styles/taskTrackAppearance';
export {
  codeLanguageHintFromFileName,
  highlightCode,
  subscribeCodeHighlightLanguages,
  type CodeHighlightResult,
} from './src/lib/codeHighlight';

export { randomId } from './src/lib/randomId';

export { autoPosition } from './src/lib/actions/autoPosition';
export {
  clickOutside,
  portalElements,
  registerPortal,
  type ClickOutsideOptions,
  type ClickOutsideParameter,
} from './src/lib/actions/clickOutside';
export { draggable } from './src/lib/actions/draggable';
export {
  drag,
  type DragEventDetail,
  type DragOptions,
  type DragPointerType,
  type DragReleaseEventDetail,
} from './src/lib/actions/drag';
export {
  swipe,
  type SwipeDetail,
  type SwipeOptions,
  type SwipePointerType,
} from './src/lib/actions/swipe';
export { portal } from './src/lib/actions/portal';
export { ripple } from './src/lib/actions/ripple';
export type { ForegroundFeedbackTone } from './src/lib/actions/foregroundFeedbackTone';
export { foregroundHover } from './src/lib/actions/foregroundHover';
export { foregroundPress } from './src/lib/actions/foregroundPress';
export { foregroundFeedback } from './src/lib/actions/foregroundFeedback';
export {
  longPress,
  createLongPressClickGuard,
  type LongPressDetail,
  type LongPressOptions,
  type LongPressPointerType,
} from './src/lib/actions/longPress';
export { touchUnavailableFeedback } from './src/lib/actions/touchUnavailableFeedback';
export {
  createSwipeRecognizer,
  type SwipeDirection,
  type SwipeGestureDetail,
  type SwipePoint,
  type SwipeRecognizerOptions,
} from './src/lib/gestures/swipe';
export {
  createDragTracker,
  type DragAxis,
  type DragDetail,
  type DragPoint,
  type DragReleaseDetail,
} from './src/lib/gestures/drag';
export * from './src/lib/htmlPreview';
export * from './src/lib/visualizeRuntime';
export { modalFocus } from './src/lib/actions/modalFocus';
export { safeErrorKind } from './src/lib/format/safeErrorKind';
export { writeClipboardText } from './src/lib/clipboard/clipboard';
export { consumeWholeFile, type WholeFileDownloadProgress } from './src/lib/wholeFileDownload';
export type { ImagePreviewProps } from './src/lib/imagePreview';
