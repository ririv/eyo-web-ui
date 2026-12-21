import {
  ArrowUpRight,
  Circle,
  Diamond,
  Heart,
  Minus,
  Square,
  Star,
  Triangle,
} from '@lucide/svelte';
import { INK } from './sketchDocument';

export const SHAPE_OPTIONS = [
  { id: 'line', icon: Minus },
  { id: 'arrow', icon: ArrowUpRight },
  { id: 'rectangle', icon: Square },
  { id: 'ellipse', icon: Circle },
  { id: 'triangle', icon: Triangle },
  { id: 'diamond', icon: Diamond },
  { id: 'star', icon: Star },
  { id: 'heart', icon: Heart },
] as const;

export const COLOR_SWATCHES = (Object.keys(INK) as (keyof typeof INK)[]).filter(
  (ink) => ink !== 'black' && ink !== 'white',
);
