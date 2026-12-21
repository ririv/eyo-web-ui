export const IFRAME_PREVIEW_NAVIGATE_MESSAGE = 'git-ui-preview:navigate';

// 文档/Markdown 预览不是完整浏览器容器。
// 对同工作区文件链接，我们有意切回外层预览组件，而不是让内层 iframe 自己导航。
// 这会改变这类链接的默认行为，因此这里只接管最窄的一类内部文件链接。
export function createPreviewNavigationScript(previewBaseUrl: string): string {
  const messageType = JSON.stringify(IFRAME_PREVIEW_NAVIGATE_MESSAGE);
  const previewOrigin = JSON.stringify(getPreviewOrigin(previewBaseUrl));
  return `<script>
const PREVIEW_ORIGIN = ${previewOrigin};

document.addEventListener('click', function(event) {
  if (event.defaultPrevented) return;
  if (!(event instanceof MouseEvent)) return;
  if (event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

  const target = event.target;
  if (!(target instanceof Element)) return;

  const link = target.closest('a[href]');
  if (!(link instanceof HTMLAnchorElement)) return;
  if (link.hasAttribute('download')) return;
  if (link.target && link.target !== '_self') return;

  const href = link.getAttribute('href');
  if (!href) return;
  if (href.startsWith('#')) return;

  const protocol = href.split(':', 1)[0]?.toLowerCase();
  if (protocol === 'javascript' || protocol === 'mailto' || protocol === 'tel') return;

  let resolved;
  try {
    resolved = new URL(href, document.baseURI);
  } catch {
    return;
  }

  if (!PREVIEW_ORIGIN || resolved.origin !== PREVIEW_ORIGIN) return;
  if (!resolved.pathname.startsWith('/preview/')) return;

  event.preventDefault();
  window.parent.postMessage(
    { type: ${messageType}, href: href },
    '*'
  );
});
</script>`;
}

export function getPreviewOrigin(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export function escapeHtmlAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}
