import { describe, expect, it } from 'vitest';
import themeDefaultsCss from './app-theme-defaults.css?raw';
import appCss from '../../app.css?raw';
import { APP_THEME_TOKENS } from './appThemeTokens';

function normalize(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').trim();
}

function declarations(css: string, selector: string): Map<string, string> {
  const start = css.indexOf(`${selector} {`);
  expect(start).toBeGreaterThanOrEqual(0);
  const body = css.slice(start, css.indexOf('\n}', start));
  const result = new Map<string, string>();
  for (const match of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
    result.set(match[1], normalize(match[2]));
  }
  return result;
}

describe('app-ui 主题变量', () => {
  it('默认值 CSS 与注册表一致', () => {
    const light = declarations(themeDefaultsCss, ':where(:root)');
    const dark = declarations(themeDefaultsCss, ':where(.dark)');

    expect(Object.fromEntries(light)).toEqual(
      Object.fromEntries(APP_THEME_TOKENS.map((token) => [token.variable, normalize(token.defaults.light)])),
    );
    expect(Object.fromEntries(dark)).toEqual(
      Object.fromEntries(
        APP_THEME_TOKENS.filter((token) => token.defaults.dark !== token.defaults.light).map((token) => [
          token.variable,
          normalize(token.defaults.dark),
        ]),
      ),
    );
  });

  it('app.css 不另写注册变量的默认值', () => {
    const registered = new Set(APP_THEME_TOKENS.map((token) => token.variable));
    const redeclared = [...declarations(appCss, ':root').keys(), ...declarations(appCss, '.dark').keys()].filter(
      (name) => registered.has(name as `--${string}`),
    );
    expect(redeclared).toEqual([]);
  });
});
