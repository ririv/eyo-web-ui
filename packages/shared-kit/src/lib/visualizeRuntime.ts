import { CirclePlay, Check, X, Plus, Minus, ArrowRight, Search, ChevronDown, Copy } from 'lucide';
import type { HtmlPreviewRuntime } from './htmlPreview';

/** 有限兼容层：只支持本地展示、基础控件和本次预览内的状态，不代理宿主操作。 */
export function createVisualizeRuntime(): HtmlPreviewRuntime {
  const icons = JSON.stringify({
    'circle-play': CirclePlay,
    check: Check,
    x: X,
    plus: Plus,
    minus: Minus,
    'arrow-right': ArrowRight,
    search: Search,
    'chevron-down': ChevronDown,
    copy: Copy,
  });
  return {
    css: VISUALIZE_CSS,
    script: `
    const unsupported = () => {report('unsupported');throw new Error('Unsupported visualization host capability');};
    let snapshot = null;
    const api = {
      get widgetState() {return snapshot;},
      async setWidgetState(value) {
        const encoded = JSON.stringify(value);
        if (encoded.length > 16384) throw new Error('Visualization state exceeds limit');
        snapshot = JSON.parse(encoded);
        window.dispatchEvent(new CustomEvent('openai:set_globals',{detail:{globals:{widgetState:snapshot}}}));
      }
    };
    Object.defineProperty(window,'openai',{value:new Proxy(api,{get:(target,key) => key in target ? Reflect.get(target,key) : unsupported}),writable:false});
    const icons = ${icons};
    const createIcons = () => {
      document.querySelectorAll('[data-lucide]').forEach(element => {
        const definition = icons[element.getAttribute('data-lucide')];
        if (!definition) {report('unsupported');return;}
        const make = ([tag, attrs, children]) => {
          const node = document.createElementNS('http://www.w3.org/2000/svg',tag);
          Object.entries(attrs).forEach(([key,value]) => node.setAttribute(key,String(value)));
          (children || []).forEach(child => node.append(make(child)));
          return node;
        };
        const icon = make(definition);
        icon.setAttribute('width','18');icon.setAttribute('height','18');icon.setAttribute('aria-hidden','true');
        element.replaceWith(icon);
      });
    };
    window.lucide = {createIcons};
    document.addEventListener('DOMContentLoaded',createIcons);
  `,
  };
}

const VISUALIZE_CSS = `
:root{color-scheme:light dark;--background:light-dark(#fff,#191919);--foreground:light-dark(#202124,#ededed);--card:light-dark(#f7f7f8,#252525);--card-foreground:var(--foreground);--popover:var(--card);--popover-foreground:var(--foreground);--primary:light-dark(#292929,#e5e5e5);--primary-foreground:light-dark(#fff,#202020);--secondary:var(--card);--secondary-foreground:var(--foreground);--muted:light-dark(#ededf0,#343434);--muted-foreground:light-dark(#61616b,#b2b2bb);--accent:var(--muted);--accent-foreground:var(--foreground);--border:light-dark(#dddde2,#44444b);--input:var(--border);--ring:var(--foreground);--blue:light-dark(#2466c9,#85b6ff);--orange:light-dark(#9b5300,#ffc47b);--green:light-dark(#26734c,#79d4a4);--red:light-dark(#b32636,#ffa0a9);--purple:light-dark(#7541a6,#c5a0ef);--yellow:light-dark(#826400,#e9ce78);--destructive:var(--red);--viz-series-1:var(--blue);--viz-series-2:var(--green);--viz-series-3:var(--orange);--viz-series-4:var(--purple);--viz-series-5:var(--red);--viz-series-6:var(--yellow);--font-size-base:14px}
*{box-sizing:border-box}body{margin:0;padding:0;background:var(--background);color:var(--foreground);font:400 var(--font-size-base)/1.5 system-ui,sans-serif;overflow-wrap:anywhere}h1,h2,h3{font-weight:500}h3{font-size:1.15rem}button,input,select,textarea{font:inherit}img,video,svg{max-width:100%}.btn{border:1px solid var(--border);border-radius:8px;background:var(--background);color:var(--foreground);padding:8px 12px;cursor:pointer}.btn-primary,button[aria-pressed=true]{background:var(--primary);color:var(--primary-foreground)}.btn-ghost{border-color:transparent;background:transparent}.btn-block{width:100%}.btn:disabled{opacity:.5;cursor:default}.viz-row,.viz-controls{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.viz-controls{margin:12px 0}.viz-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:12px}.card{padding:16px;border:1px solid var(--border);border-radius:12px;background:var(--card);color:var(--card-foreground)}.form-label{display:block}.form-control,.form-select{max-width:100%;padding:8px;border:1px solid var(--border);border-radius:6px;background:var(--background);color:var(--foreground)}.form-range{display:block;margin:0;width:100%;accent-color:var(--primary)}.form-check{display:flex;gap:8px;align-items:center}.text-small{font-size:12px}.text-muted{color:var(--muted-foreground)}.text-destructive{color:var(--destructive)}.tabular-nums{font-variant-numeric:tabular-nums}.text-center{text-align:center}.text-end{text-align:right}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.table{width:100%;border-collapse:collapse}.table th,.table td{padding:8px;text-align:start;border-bottom:1px solid var(--border)}.table-responsive,pre{overflow:auto}.progress{background:var(--muted);height:8px;border-radius:4px;overflow:hidden}.progress-bar{height:100%;background:var(--viz-series-1)}hr{border:0;border-top:1px solid var(--border)}[hidden]{display:none!important}@media(pointer:coarse){.btn{min-height:44px}input,textarea,select{font-size:16px}}@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
`;
