import type { SiteIcon } from '@ririv/agent-ui';

export const SITE_ICON_METHOD = 'ext/webSearch/siteIcon';
const MAX_CACHED_ORIGINS = 64;
const unavailable = { status: 'unavailable' } as const;

export function createSiteIconLoader(request: (origin: string) => Promise<SiteIcon>) {
  const cache = new Map<string, Promise<SiteIcon>>();
  const pending = new Map<string, Promise<SiteIcon>>();
  return (origin: string): Promise<SiteIcon> => {
    const inFlight = pending.get(origin);
    if (inFlight) return inFlight;
    const cached = cache.get(origin);
    if (cached) {
      cache.delete(origin);
      cache.set(origin, cached);
      return cached;
    }
    const load = Promise.resolve()
      .then(() => request(origin))
      .catch(() => unavailable)
      .then((icon) => {
        pending.delete(origin);
        cache.set(origin, load);
        const oldest = cache.keys().next();
        if (cache.size > MAX_CACHED_ORIGINS && !oldest.done) cache.delete(oldest.value);
        return icon;
      });
    pending.set(origin, load);
    return load;
  };
}
