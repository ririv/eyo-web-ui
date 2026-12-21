import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { keepCompleteFontAssets } from './betterOfficeFonts';

describe('Office 只读预览字体构建', () => {
  it('保留当前依赖的所有完整 CJK 字体，移除每种分片资源', () => {
    const entry = createRequire(import.meta.url).resolve('@betteroffice/fonts-cjk');
    const original = readFileSync(entry, 'utf8');
    const { faces } = JSON.parse(readFileSync(join(dirname(entry), '../assets/manifest.json'), 'utf8'));
    const code = keepCompleteFontAssets(original, faces);
    for (const { file, slices } of faces) {
      expect(code).toContain(`../assets/${file}`);
      expect(code).not.toContain(`../assets/${slices.index.split('/')[0]}/`);
    }
    expect(code).toContain('export');
  });

  it('依照清单保留解码字典，而不是按文件扩展名取舍', () => {
    const faces = [{ file: 'face.otf.zst', dict: 'dict.zst', slices: { index: 'face/slices.json' } }];
    const source = `const CJK_FONT_ASSET_URLS = {
      'face.otf.zst': () => new URL('../assets/face.otf.zst', import.meta.url),
      'dict.zst': () => new URL('../assets/dict.zst', import.meta.url),
      'face/slices.json': () => new URL('../assets/face/slices.json', import.meta.url)
    };`;
    const retained = keepCompleteFontAssets(source, faces);
    expect(retained).toContain('../assets/dict.zst');
    expect(retained).not.toContain('../assets/face/slices.json');
    expect(() => keepCompleteFontAssets(source.replaceAll('dict.zst', 'other.zst'), faces)).toThrow('未分类资源');
  });
});
