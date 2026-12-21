import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { normalizePath, type Plugin } from 'vite';

// 0.6.1 没有公开编码前的画布。只接管已绘制画布的交付，不复制上游字体和排版实现。
const rendererPatches = {
  docx: {
    chunk: 'chunk-Z6FYQ34A.mjs',
    replacements: [
      ['T(t.scale),r=Math.ceil(e.width*n)', 'T(t.canvasOutput ? t.canvasOutput.scale(e.width,e.height) : t.scale),r=Math.ceil(e.width*n)'],
      ['let p=new Uint8Array(await(await Re(f)).arrayBuffer());', 'let p=t.canvasOutput ? t.canvasOutput.accept(f) : new Uint8Array(await(await Re(f)).arrayBuffer());'],
      ['o$1();let v=c.page(d);', 'o$1();if(i.describePages)return i.describePages(c.displayList.pages.map(({width,height})=>({width,height})));let v=c.page(d);'],
    ],
  },
  xlsx: {
    chunk: 'chunk-E4HKBJOP.js',
    replacements: [
      ['signal:n.signal,fonts:n.fonts});Ut', 'signal:n.signal,fonts:n.fonts,canvasOutput:n.canvasOutput});Ut'],
      ['signal:n.signal,fonts:i,fallbacks:s})', 'signal:n.signal,fonts:i,fallbacks:s,canvasOutput:n.canvasOutput})'],
      ['new Uint8Array(await(await qn(s)).arrayBuffer())', 'e.canvasOutput ? e.canvasOutput.accept(s) : new Uint8Array(await(await qn(s)).arrayBuffer())'],
    ],
  },
  pptx: {
    chunk: 'chunk-COS6CTH7.js',
    replacements: [
      ['function cr(t,e){let n=e.scale??1;', 'function cr(t,e){let n=e.canvasOutput ? e.canvasOutput.scale(t.width,t.height) : e.scale??1;'],
      ['new Uint8Array(await(await ur(u)).arrayBuffer())', 'e.canvasOutput ? e.canvasOutput.accept(u) : new Uint8Array(await(await ur(u)).arrayBuffer())'],
    ],
  },
} as const;

type Format = keyof typeof rendererPatches;

export function patchCanvasRenderer(format: Format, code: string): string {
  for (const [before, after] of rendererPatches[format].replacements) {
    const start = code.indexOf(before);
    if (start === -1 || start !== code.lastIndexOf(before)) {
      throw new Error(`BetterOffice ${format} 画布接口与锁定版本不匹配，请核对上游编码路径`);
    }
    code = code.slice(0, start) + after + code.slice(start + before.length);
  }
  return code;
}

export function betterOfficeCanvas(): Plugin {
  const require = createRequire(import.meta.url);
  const renderers = (Object.entries(rendererPatches) as [Format, (typeof rendererPatches)[Format]][])
    .map(([format, { chunk }]) => [join(dirname(require.resolve(`@betteroffice/${format}`)), chunk), format] as const);
  const formats = new Map(renderers.map(([path, format]) => [normalizePath(path), format]));
  return {
    name: 'betteroffice-canvas-output',
    enforce: 'pre',
    buildStart() {
      // 即使该功能未打入当前产物，升级依赖也要显式核对这层桥接。
      for (const [path, format] of renderers) patchCanvasRenderer(format, readFileSync(path, 'utf8'));
    },
    transform(code, id) {
      const format = formats.get(id.split('?')[0]);
      if (format) return { code: patchCanvasRenderer(format, code), map: null };
    },
  };
}
