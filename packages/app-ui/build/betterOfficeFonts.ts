import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, posix } from 'node:path';
import { normalizePath, parseAst, type Plugin } from 'vite';

type FontFaceAsset = { file: string; dict: string | null; slices?: { index: string } };

/** Strip optional CJK glyph slices from the bundled URL map before Vite copies assets. */
export function keepCompleteFontAssets(code: string, faces: readonly FontFaceAsset[]): string {
  const complete = new Set(faces.flatMap(({ file, dict }) => dict ? [file, dict] : [file]));
  const sliceDirs = new Set(faces.flatMap(({ slices }) => slices ? [posix.dirname(slices.index)] : []));
  const declaration = parseAst(code).body
    .flatMap((node) => node.type === 'VariableDeclaration' ? node.declarations : [])
    .find(({ id }) => id.type === 'Identifier' && id.name === 'CJK_FONT_ASSET_URLS');
  const assets = declaration?.init;
  if (assets?.type !== 'ObjectExpression' || complete.size === 0 || sliceDirs.size === 0) {
    throw new Error('BetterOffice CJK 资源表结构已变更，请重新核对完整字体和分片');
  }
  const retained = [];
  const remaining = new Set(complete);
  for (const entry of assets.properties) {
    const key = entry.type === 'Property' && !entry.computed && entry.key.type === 'Literal' ? entry.key.value : null;
    if (typeof key === 'string' && remaining.delete(key)) {
      retained.push(code.slice(entry.start, entry.end));
    } else if (typeof key !== 'string' || !sliceDirs.has(posix.dirname(key))) {
      throw new Error('BetterOffice CJK 资源表存在未分类资源，请核对上游更新');
    }
  }
  if (remaining.size !== 0 || retained.length === assets.properties.length) {
    throw new Error('BetterOffice CJK 资源表未匹配完整字体与分片');
  }
  return code.slice(0, assets.start) + '{\n' + retained.join(',\n') + '\n}' + code.slice(assets.end);
}

export function betterOfficePreviewFonts(): Plugin {
  const require = createRequire(import.meta.url);
  const entry = normalizePath(require.resolve('@betteroffice/fonts-cjk'));
  const manifest = join(dirname(entry), '../assets/manifest.json');
  return {
    name: 'betteroffice-preview-fonts',
    enforce: 'pre',
    transform(code, id) {
      if (id !== entry) return;
      // 当前 Office 只读 Canvas 预览不启用渐进式字体。若接编辑器或启用
      // progressive / slicedFonts，先恢复所需分片并复测离线预览；不要依赖缺失资源后的回退。
      // 按清单保留完整字体和解码字典，不按 .zst 后缀删除资源。
      this.addWatchFile(manifest);
      const { faces } = JSON.parse(readFileSync(manifest, 'utf8')) as { faces: FontFaceAsset[] };
      return { code: keepCompleteFontAssets(code, faces), map: null };
    },
  };
}
