import type { SiteIcon } from '@ririv/agent-ui';

// 本地图标样本；Mock 不访问真实站点。
const pythonSiteIcon =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAANklEQVR4nGNggAKDvJn/ScEM6IBsA0jViGEQTQz4/6IZK6a/Abj4Q9ALZMfCwBlA35Q44LkRAF1uO4UyVQ9CAAAAAElFTkSuQmCC';
const viteSiteIcon = `data:image/svg+xml;base64,${btoa(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path fill="#8b5cf6" d="M1 5l15 26L31 5l-15 4z"/><path fill="#facc15" d="M18 1l-8 15 6-1-2 12 10-16-7 1 4-11z"/></svg>',
)}`;

export function mockSiteIcon(origin: string | null): SiteIcon {
  switch (origin) {
    case 'https://docs.python.org':
      return { status: 'available', dataUrl: pythonSiteIcon };
    case 'https://vite.dev':
    case 'https://cn.vite.dev':
      return { status: 'available', dataUrl: viteSiteIcon };
    default:
      return { status: 'unavailable' };
  }
}
