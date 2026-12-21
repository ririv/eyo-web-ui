import { describe, expect, it } from 'vitest';
import { compile } from 'tailwindcss';
import tailwindcss from '@tailwindcss/vite';
import { createServer } from 'vite';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEWPORT_BREAKPOINTS, viewportMediaQuery } from '../src/lib/styles/breakpoints';
import { responsiveTheme, responsiveThemeCss } from './responsiveTheme';

describe('CSS 与脚本共用视口断点', () => {
  it('Tailwind 的正向、反向和组合变体都使用同一份像素定义', async () => {
    // 编译真实 Tailwind 变体，而不只检查注入文本，防止默认 rem 断点重新混入。
    const compiler = await compile(`${responsiveThemeCss()}\n@tailwind utilities;`);
    const candidates = Object.keys(VIEWPORT_BREAKPOINTS).flatMap((name) => [
      `${name}:flex`,
      `max-${name}:hidden`,
    ]);
    const css = compiler.build([...candidates, 'md:max-lg:block']);
    for (const [name, width] of Object.entries(VIEWPORT_BREAKPOINTS)) {
      expect(viewportMediaQuery(name as keyof typeof VIEWPORT_BREAKPOINTS)).toBe(
        `(min-width: ${width}px)`,
      );
      expect(css).toContain(`@media (width >= ${width}px)`);
      expect(css).toContain(`@media (width < ${width}px)`);
    }
    expect(css).not.toMatch(/@media[^\n]*\drem/);
  });

  it('构建插件只处理明确指定的宿主样式，且先于 Tailwind 执行', async () => {
    const plugin = responsiveTheme('/project/src/app.css');
    expect(plugin.enforce).toBe('pre');
    const hook = plugin.transform;
    if (!hook || typeof hook === 'function') throw new Error('缺少响应式样式转换过滤器');
    const filter = hook.filter?.id;
    if (!(filter instanceof RegExp)) throw new Error('缺少宿主样式过滤规则');
    expect(filter.test('/project/src/other.css')).toBe(false);
    expect(filter.test('/project/src/app.css?direct')).toBe(true);
    const transform = hook.handler.bind({} as never);
    const source = "@import 'tailwindcss';";
    expect(await transform(source, '/project/src/app.css?direct')).toEqual({
      code: `${source}\n${responsiveThemeCss()}\n`,
      map: null,
    });
  });

  it('真实 Vite 开发转换也覆盖默认 rem 断点，而不只在生产编译中生效', async () => {
    const stylesheet = fileURLToPath(new URL('./fixtures/responsive.css', import.meta.url));
    const server = await createServer({
      configFile: false,
      envFile: false,
      root: dirname(stylesheet),
      server: { middlewareMode: true },
      optimizeDeps: { noDiscovery: true, include: [] },
      plugins: [responsiveTheme(stylesheet), tailwindcss()],
    });
    try {
      const result = await server.transformRequest('/responsive.css');
      expect(result?.code).toContain('@media (width >= 768px)');
      expect(result?.code).toContain('@media (width >= 1024px)');
      expect(result?.code).not.toContain('@media (width >= 48rem)');
      expect(result?.code).not.toContain('@media (width >= 64rem)');
    } finally {
      await server.close();
    }
  });
});
