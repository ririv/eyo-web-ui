import type { ThemeScheme } from '@ririv/theme-runtime';
import type { Plugin } from 'vite';
import { APP_THEME_TOKENS } from '../src/lib/theme/appThemeTokens';
import { CODE_THEME_TOKENS } from '../../agent-ui/src/theme/tokens';
import { mapApprovalCodePalette } from '../src/lib/theme/approvalCodePalette';
import { mapNativePalette, readStaticSrgb } from '../src/lib/theme/nativePalette';

export function buildApprovalCodePaletteAsset() {
  const definitions = new Map<string, (typeof APP_THEME_TOKENS)[number]['defaults']>(
    [...APP_THEME_TOKENS, ...CODE_THEME_TOKENS].map(({ variable, defaults }) => [variable, defaults]),
  );
  const paletteFor = (scheme: ThemeScheme) => mapApprovalCodePalette((token) => {
    const value = definitions.get(token)?.[scheme];
    const color = value === undefined ? undefined : readStaticSrgb(value);
    if (color === undefined) throw new Error(`审批代码色必须为静态 sRGB：${token} = ${value}`);
    return color;
  });
  return { light: paletteFor('light'), dark: paletteFor('dark') };
}

export function buildNativePaletteAsset() {
  const paletteFor = (scheme: ThemeScheme) => {
    const definitions = new Map<string, string>(
      APP_THEME_TOKENS.map((token) => [token.variable, token.defaults[scheme]]),
    );
    const resolve = (name: string, path: string[] = []): string => {
      if (path.includes(name)) throw new Error(`主题颜色循环引用：${[...path, name].join(' → ')}`);
      const value = definitions.get(name);
      if (!value) throw new Error(`原生配色引用未知主题变量：${name}`);
      const dependency = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value)?.[1];
      return dependency ? resolve(dependency, [...path, name]) : value;
    };
    return mapNativePalette((token) => {
      const value = resolve(token);
      const color = readStaticSrgb(value);
      if (color === undefined) throw new Error(`共享主题颜色必须为静态 sRGB：${token} = ${value}`);
      return color;
    });
  };
  return { light: paletteFor('light'), dark: paletteFor('dark') };
}

export function nativePaletteAsset(): Plugin {
  return {
    name: 'native-palette',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'approval-code-palette.json',
        source: JSON.stringify(buildApprovalCodePaletteAsset()),
      });
      this.emitFile({
        type: 'asset',
        fileName: 'native-palette.json',
        source: JSON.stringify(buildNativePaletteAsset()),
      });
    },
  };
}
