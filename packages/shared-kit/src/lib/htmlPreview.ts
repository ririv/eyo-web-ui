export type HtmlPreviewProfile = 'document' | 'visualize';

/** HTML 只能运行自身脚本；资源加载、表单提交和子框架均不获得宿主权限。 */
export const HTML_PREVIEW_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";

export type HtmlPreviewRuntime = { css: string; script: string };

/** 使用惰性文档解析，确保策略和运行时总是在用户脚本之前。 */
export function buildHtmlPreviewDocument(content: string, runtime?: HtmlPreviewRuntime): string {
  const doc = new DOMParser().parseFromString(content, 'text/html');
  doc.querySelectorAll('base, meta[http-equiv]').forEach((element) => element.remove());
  const policy = doc.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content = HTML_PREVIEW_CSP;
  const viewport = doc.createElement('meta');
  viewport.name = 'viewport';
  viewport.content = 'width=device-width, initial-scale=1';
  const style = doc.createElement('style');
  style.textContent =
    runtime?.css ??
    ':root{color-scheme:light dark} body{overflow-wrap:anywhere} img,video{max-width:100%}';
  const script = doc.createElement('script');
  // CSP 本身不禁止 iframe 自身导航，额外拦截用户触发的链接和表单。
  script.textContent = `(() => {
    const report = (kind) => parent.postMessage({type:'html-preview:issue',kind},'*');
    document.addEventListener('securitypolicyviolation', () => report('blocked'));
    window.addEventListener('error', () => report('runtime'));
    window.addEventListener('unhandledrejection', () => report('runtime'));
    document.addEventListener('click', event => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (link && !link.getAttribute('href').startsWith('#')) {event.preventDefault();report('blocked');}
    }, true);
    document.addEventListener('submit', event => {event.preventDefault();report('blocked');}, true);
    document.addEventListener('DOMContentLoaded', () => {
      let scheduled = false;
      let lastHeight = -1;
      const measure = () => {
        scheduled = false;
        const body = document.body;
        const bounds = body.getBoundingClientRect();
        const rootBounds = document.documentElement.getBoundingClientRect();
        const marginBottom = parseFloat(getComputedStyle(body).marginBottom) || 0;
        // 根节点布局框包含折叠外边距；转为文档坐标，避免内部滚动改变测量值。
        // 不读取根节点 scrollHeight，避免旧视口高度阻止内容收缩。
        const height = Math.max(0, Math.ceil(Math.max(rootBounds.height, bounds.top + window.scrollY + Math.max(bounds.height, body.scrollHeight) + marginBottom)));
        if (height === lastHeight) return;
        lastHeight = height;
        parent.postMessage({type:'html-preview:resize',height},'*');
      };
      const schedule = () => {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(measure);
      };
      const observer = new ResizeObserver(schedule);
      observer.observe(document.body);
      observer.observe(document.documentElement);
      new MutationObserver(schedule).observe(document.body, {subtree:true,childList:true,characterData:true,attributes:true});
      document.addEventListener('load', schedule, true);
      document.fonts.ready.then(schedule);
      schedule();
    });
    ${runtime?.script ?? ''}
  })();`;
  doc.head.prepend(policy, viewport, style, script);
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

/** 外层策略限制子框架导航，避免页面通过 location 跳转绕过 connect-src。 */
export function buildHtmlPreviewEnvelope(content: string, runtime?: HtmlPreviewRuntime): string {
  const doc = new DOMParser().parseFromString(
    '<!doctype html><html><head></head><body></body></html>',
    'text/html',
  );
  const policy = doc.createElement('meta');
  policy.httpEquiv = 'Content-Security-Policy';
  policy.content =
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src about:; base-uri 'none'; form-action 'none'";
  const style = doc.createElement('style');
  style.textContent =
    'html,body,iframe{margin:0;width:100%;height:100%;border:0}iframe{display:block}body{overflow:hidden}';
  const frame = doc.createElement('iframe');
  frame.title = 'HTML';
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.srcdoc = buildHtmlPreviewDocument(content, runtime);
  const script = doc.createElement('script');
  script.textContent = `
    const frame=document.querySelector('iframe');
    window.addEventListener('message',event=>{
      if(event.source!==frame.contentWindow) return;
      const data=event.data;
      if(data?.type==='html-preview:issue') parent.postMessage({type:data.type,kind:data.kind},'*');
      if(data?.type==='html-preview:resize' && Number.isSafeInteger(data.height) && data.height>=0)
        parent.postMessage({type:data.type,height:data.height},'*');
    });
    document.addEventListener('securitypolicyviolation',()=>parent.postMessage({type:'html-preview:issue',kind:'blocked'},'*'));
  `;
  doc.head.append(policy, style);
  doc.body.append(frame, script);
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}
