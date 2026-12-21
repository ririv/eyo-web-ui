import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const packageRoot = path.resolve(import.meta.dirname, '..');
const assetDirectory = path.join(packageRoot, 'assets');
const assets = readdirSync(assetDirectory).filter((fileName) => fileName.endsWith('.svg'));
const platformBrandAssets = new Set(['linux-24.svg', 'windows-24.svg']);

describe('图标资产契约', () => {
  it('所有图标都使用显式的原生尺寸命名', () => {
    for (const fileName of assets) {
      expect(fileName).toMatch(/^.+-\d+\.svg$/);
    }
  });

  it.each(assets)('%s 使用合法视口和配色，且不包含全局 id', (fileName) => {
    const source = readFileSync(path.join(assetDirectory, fileName), 'utf8');
    if (!platformBrandAssets.has(fileName)) {
      expect(source).toContain('currentColor');
      expect(source).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    }
    expect(source).not.toMatch(/\sid=["']/);
    expect(source).toMatch(/viewBox=["'][^"']+["']/);
  });
});
