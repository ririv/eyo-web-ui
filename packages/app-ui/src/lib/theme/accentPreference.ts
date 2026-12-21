import type { ThemeTokenModes, ThemeTokenOverrides } from '@ririv/theme-runtime';
import { ACCENT_PREFERENCES_STORAGE_KEY } from '../storageKeys';

export const ACCENT_COLORS = {
  blue: { light: '#4c82f3', dark: '#77a7ff' },
  teal: { light: '#39a79a', dark: '#5eead4' },
  green: { light: '#3ba564', dark: '#6bdc95' },
  orange: { light: '#da733e', dark: '#ffae70' },
  pink: { light: '#db6094', dark: '#f995c1' },
} as const satisfies Record<string, ThemeTokenModes>;

export type AccentColorId = keyof typeof ACCENT_COLORS;
export type AccentChoice = 'theme' | AccentColorId;
declare const hexColor: unique symbol;
type HexColor = `#${string}` & { readonly [hexColor]: true };
export type CustomAccentColors = Readonly<{ type: 'custom' } & (
  | { light: HexColor; dark: HexColor | null }
  | { light: null; dark: HexColor }
)>;
export type CustomAccent = CustomAccentColors & Readonly<{ id: string }>;
type InvalidCustomAccent =
  | Readonly<{ type: 'empty' }>
  | Readonly<{ type: 'invalid'; scheme: keyof ThemeTokenModes }>;
export type AccentSelection = AccentChoice | CustomAccent;
export type AccentPreferences = Readonly<{
  selected: AccentSelection;
  custom: readonly CustomAccent[];
}>;
export type AccentPaletteState =
  | Readonly<{ type: 'ready'; preferences: AccentPreferences }>
  | Readonly<{ type: 'invalid' }>;

const DEFAULT_ACCENT_PREFERENCES: AccentPreferences = { selected: 'theme', custom: [] };
export const DEFAULT_ACCENT_PALETTE = { type: 'ready', preferences: DEFAULT_ACCENT_PREFERENCES } as const satisfies AccentPaletteState;

type AccentStorage = Pick<Storage, 'getItem' | 'setItem'>;

function parseHexColor(input: string): HexColor | null {
  const digits = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim())?.[1]?.toLowerCase();
  if (!digits) return null;
  const normalized = digits.length === 3 ? digits.replace(/./g, (digit) => digit.repeat(2)) : digits;
  return `#${normalized}` as HexColor;
}

export function parseCustomAccent(lightInput: string, darkInput: string): CustomAccentColors | InvalidCustomAccent {
  const light = parseHexColor(lightInput);
  const dark = parseHexColor(darkInput);
  if (!light && lightInput.trim()) return { type: 'invalid', scheme: 'light' };
  if (!dark && darkInput.trim()) return { type: 'invalid', scheme: 'dark' };
  if (light) return { type: 'custom', light, dark };
  if (dark) return { type: 'custom', light: null, dark };
  return { type: 'empty' };
}

function sameColors(left: CustomAccentColors, right: CustomAccentColors): boolean {
  return left.light === right.light && left.dark === right.dark;
}

/** Resolve missing sides for display only; never fill the stored palette or the editor. */
export function resolveCustomAccent({ light, dark }: CustomAccentColors): { light: HexColor; dark: HexColor } {
  return light === null ? { light: dark, dark } : { light, dark: dark ?? light };
}

function serialize(preferences: AccentPreferences): string {
  const { selected, custom } = preferences;
  return JSON.stringify({
    selected: typeof selected === 'string' ? selected : selected.id,
    custom: custom.map(({ id, light, dark }) => ({ id, light, dark })),
  });
}

function parseStoredPreferences(raw: string | null): AccentPreferences | null {
  if (raw === null) return DEFAULT_ACCENT_PREFERENCES;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
  if (typeof data !== 'object' || data === null) return null;
  const { selected, custom } = data as { selected?: unknown; custom?: unknown };
  if (!Array.isArray(custom)) return null;
  const colors = new Map<string, CustomAccent>();
  for (const entry of custom) {
    if (typeof entry !== 'object' || entry === null) return null;
    const { id, light, dark } = entry as { id?: unknown; light?: unknown; dark?: unknown };
    if (typeof id !== 'string' || !id.startsWith('custom-') || colors.has(id)) return null;
    if ((typeof light !== 'string' && light !== null) || (typeof dark !== 'string' && dark !== null)) return null;
    const color = parseCustomAccent(light ?? '', dark ?? '');
    if (color.type !== 'custom' || color.light !== light || color.dark !== dark) return null;
    if ([...colors.values()].some((entry) => sameColors(entry, color))) return null;
    colors.set(id, { ...color, id });
  }
  const palette = [...colors.values()];
  if (selected === 'theme') return { selected, custom: palette };
  if (typeof selected === 'string' && Object.hasOwn(ACCENT_COLORS, selected)) {
    return { selected: selected as AccentColorId, custom: palette };
  }
  const active = typeof selected === 'string' ? colors.get(selected) : undefined;
  if (active) return { selected: active, custom: palette };
  return null;
}

/** Pick the better-contrasting foreground for a solid sRGB accent surface. */
function customForeground(color: HexColor): '#000000' | '#ffffff' {
  const [red, green, blue] = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(color.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  return (luminance + 0.05) ** 2 >= 1.05 * 0.05 ? '#000000' : '#ffffff';
}

function resolveAccentTokens(selection: AccentSelection): ThemeTokenOverrides {
  if (selection === 'theme') return {};
  const resolveColors = (custom: CustomAccent) => {
    const color = resolveCustomAccent(custom);
    return {
      color,
      foreground: { light: customForeground(color.light), dark: customForeground(color.dark) },
    };
  };
  const { color, foreground } = typeof selection === 'string'
    ? { color: ACCENT_COLORS[selection], foreground: { light: '#ffffff', dark: '#1a1b1e' } }
    : resolveColors(selection);
  // 悬浮色朝各模式前景的反方向混合，保持自定义色的对比度。
  const hoverMix = (scheme: keyof ThemeTokenModes) => foreground[scheme] === '#ffffff' ? 'black' : 'white';
  return {
    '--color-accent': color,
    '--color-accent-hover': {
      light: `color-mix(in srgb, ${color.light} 88%, ${hoverMix('light')})`,
      dark: `color-mix(in srgb, ${color.dark} 82%, ${hoverMix('dark')})`,
    },
    '--color-accent-soft': {
      light: `color-mix(in srgb, ${color.light} 8%, transparent)`,
      dark: `color-mix(in srgb, ${color.dark} 12%, transparent)`,
    },
    '--color-primary-button-foreground': foreground,
  };
}

export function createAccentPreference() {
  let state: AccentPaletteState = DEFAULT_ACCENT_PALETTE;
  const listeners = new Set<() => void>();

  function apply(next: AccentPaletteState) {
    state = next;
    for (const listener of listeners) listener();
  }

  function readyPreferences(): AccentPreferences {
    if (state.type !== 'ready') throw new Error('强调色色板尚未恢复');
    return state.preferences;
  }

  function save(updated: AccentPreferences, storage: AccentStorage) {
    const value = serialize(updated);
    if (serialize(readyPreferences()) === value) return;
    storage.setItem(ACCENT_PREFERENCES_STORAGE_KEY, value);
    apply({ type: 'ready', preferences: updated });
  }

  return {
    getSelection: () => readyPreferences().selected,
    getPreferences: readyPreferences,
    getState: () => state,
    // 损坏的色板不参与主题投影；设置页提供显式恢复，读取时不改写原数据。
    getTokens: () => state.type === 'ready' ? resolveAccentTokens(state.preferences.selected) : {},
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    restore(storage: AccentStorage) {
      const restored = parseStoredPreferences(storage.getItem(ACCENT_PREFERENCES_STORAGE_KEY));
      if (!restored) {
        if (state.type !== 'invalid') apply({ type: 'invalid' });
        return;
      }
      if (state.type === 'invalid' || serialize(restored) !== serialize(state.preferences)) {
        apply({ type: 'ready', preferences: restored });
      }
    },
    resetInvalid(storage: AccentStorage) {
      if (state.type !== 'invalid') return;
      storage.setItem(ACCENT_PREFERENCES_STORAGE_KEY, serialize(DEFAULT_ACCENT_PREFERENCES));
      apply(DEFAULT_ACCENT_PALETTE);
    },
    select(next: AccentSelection, storage: AccentStorage) {
      const preferences = readyPreferences();
      const selected = typeof next === 'string' ? next : preferences.custom.find(({ id }) => id === next.id);
      if (selected === undefined) throw new Error('待选择的自定义强调色不存在');
      save({ ...preferences, selected }, storage);
    },
    add(color: CustomAccentColors, storage: AccentStorage): CustomAccent | null {
      const preferences = readyPreferences();
      if (preferences.custom.some((entry) => sameColors(entry, color))) return null;
      const next = { ...color, id: `custom-${crypto.randomUUID()}` };
      save({ selected: next, custom: [...preferences.custom, next] }, storage);
      return next;
    },
    replace(id: string, color: CustomAccentColors, storage: AccentStorage) {
      const preferences = readyPreferences();
      if (preferences.custom.some((entry) => entry.id !== id && sameColors(entry, color))) {
        return false;
      }
      if (!preferences.custom.some((entry) => entry.id === id)) {
        throw new Error('待编辑的自定义强调色不存在');
      }
      const next = { ...color, id };
      save({
        selected: typeof preferences.selected !== 'string' && preferences.selected.id === id
          ? next
          : preferences.selected,
        custom: preferences.custom.map((entry) => entry.id === id ? next : entry),
      }, storage);
      return true;
    },
    remove(custom: CustomAccent, storage: AccentStorage) {
      const preferences = readyPreferences();
      if (!preferences.custom.some((entry) => entry.id === custom.id)) {
        throw new Error('待删除的自定义强调色不存在');
      }
      save({
        selected: typeof preferences.selected !== 'string' && preferences.selected.id === custom.id
          ? 'theme'
          : preferences.selected,
        custom: preferences.custom.filter((entry) => entry.id !== custom.id),
      }, storage);
    },
  };
}

export const appAccentPreference = createAccentPreference();
