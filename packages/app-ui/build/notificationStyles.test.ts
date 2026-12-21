import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import postcss from 'postcss';
import { build } from 'vite';
import { expect, it } from 'vitest';

it('生产构建的通知样式保留 Android WebView 可识别的标准模糊属性', async () => {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const entry = fileURLToPath(new URL(
    '../../shared-kit-svelte/src/components/controls/Message.svelte',
    import.meta.url,
  ));
  const result = await build({
    root,
    configFile: false,
    mode: 'production',
    publicDir: false,
    logLevel: 'silent',
    plugins: [svelte()],
    build: { write: false, rollupOptions: { input: entry } },
  });

  const notificationBlur: string[] = [];
  for (const bundle of Array.isArray(result) ? result : [result]) {
    if (!('output' in bundle)) throw new Error('生产构建未返回产物');
    for (const asset of bundle.output) {
      if (asset.type !== 'asset' || !asset.fileName.endsWith('.css')) continue;
      const css = postcss.parse(Buffer.from(asset.source).toString('utf8'));
      css.walkRules((rule) => {
        if (!rule.selector.includes('.message')) return;
        rule.walkDecls('backdrop-filter', (declaration) => {
          notificationBlur.push(declaration.value);
        });
      });
    }
  }
  expect(notificationBlur).toContain('blur(12px)');
});
