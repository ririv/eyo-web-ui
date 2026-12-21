import type { Ink } from './sketchDocument';

export type SketchScheme = 'light' | 'dark';

type PaperAppearance = {
  background: Ink;
  defaultInk: 'black' | 'white';
  back: Ink;
  foldShade: readonly [string, string, string];
  releaseLight: number;
  releaseShade: number;
};

/** The active theme controls the paper appearance, not the stored ink. */
export const SKETCH_PAPER: Record<SketchScheme, PaperAppearance> = {
  light: {
    background: '#F8F8F7',
    defaultInk: 'black',
    back: '#E8E8EA',
    foldShade: ['rgb(0 0 0 / 18%)', 'rgb(255 255 255 / 46%)', 'rgb(255 255 255 / 13%)'],
    releaseLight: 0.7,
    releaseShade: 0.18,
  },
  dark: {
    background: '#212121',
    defaultInk: 'white',
    back: '#2C2C2C',
    foldShade: ['rgb(0 0 0 / 35%)', 'rgb(255 255 255 / 9%)', 'rgb(255 255 255 / 4%)'],
    releaseLight: 0.24,
    releaseShade: 0.36,
  },
};
