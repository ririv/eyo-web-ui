import type { INK, Ink, Sheet, SketchShape } from './sketchDocument';
import type { SketchScheme } from './sketchAppearance';

export type SketchBoardLabels = {
  close: string;
  select: string;
  pen: string;
  text: string;
  paper: string;
  tools: string;
  shapes: string;
  shapeSelected: (shape: string) => string;
  shapeNames: Record<Exclude<SketchShape, 'doubleArrow'>, string>;
  eraser: string;
  eraserSize: string;
  deleteSelection: string;
  clearCanvas: string;
  peelCornerHint: string;
  history: string;
  undo: string;
  redo: string;
  fontSize: string;
  strokeWidth: string;
  openFailed: string;
  exportFailed: string;
  export: string;
  colors: string;
  customColor: string;
  colorNames: Record<keyof typeof INK, string>;
};

export type SketchBoardProps = {
  initial: Sheet;
  scheme: SketchScheme;
  initialInk?: Ink;
  labels: SketchBoardLabels;
  windowAction?: {
    type: 'maximize' | 'restore';
    label: string;
    activate: () => void;
  };
  safeArea: { top: string; right: string; bottom: string; left: string };
  onChange: (sheet: Sheet, ink: Ink) => void;
  onInkChange: (ink: Ink) => void;
  onExport: (pngDataUrl: string) => void;
  onClose: () => void;
};
