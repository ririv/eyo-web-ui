import { describe, expect, it } from 'vitest';
import themeDefaultsCss from '../styles/theme-defaults.css?raw';
import {
  CHAT_EVENT_THEME_TOKENS,
  CHAT_TYPOGRAPHY_TOKENS,
  CODE_THEME_TOKENS,
  type AgentUiThemeToken,
} from './tokens.js';

const ALL_TOKENS: readonly AgentUiThemeToken[] = [
  ...CHAT_TYPOGRAPHY_TOKENS,
  ...CHAT_EVENT_THEME_TOKENS,
  ...CODE_THEME_TOKENS,
];

function normalize(value: string): string {
  return value.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')').trim();
}

function declarations(selector: string): Map<string, string> {
  const start = themeDefaultsCss.indexOf(`${selector} {`);
  expect(start).toBeGreaterThanOrEqual(0);
  const body = themeDefaultsCss.slice(start, themeDefaultsCss.indexOf('\n}', start));
  const result = new Map<string, string>();
  // 格式化工具会把长值折行，这里按分号切分并把空白规整为单个空格后比较。
  for (const match of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
    result.set(match[1], normalize(match[2]));
  }
  return result;
}

describe('agent-ui 主题变量', () => {
  it('变量名不重复', () => {
    const names = ALL_TOKENS.map((token) => token.variable);
    expect(new Set(names).size).toBe(names.length);
  });

  it('styles.css 的默认值与注册表一致', () => {
    const light = declarations(':where(:root)');
    const dark = declarations(':where(.dark)');
    const expectedDark = ALL_TOKENS.filter((token) => token.defaults.dark !== token.defaults.light);

    expect(Object.fromEntries(light)).toEqual(
      Object.fromEntries(
        ALL_TOKENS.map((token) => [token.variable, normalize(token.defaults.light)]),
      ),
    );
    expect(Object.fromEntries(dark)).toEqual(
      Object.fromEntries(
        expectedDark.map((token) => [token.variable, normalize(token.defaults.dark)]),
      ),
    );
  });
});
