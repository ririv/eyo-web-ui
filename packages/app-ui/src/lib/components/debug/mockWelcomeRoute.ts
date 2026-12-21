export type MockWelcomeRoute = 'model' | 'phone' | 'phone-methods';

export function readMockWelcomeRoute(search: string): MockWelcomeRoute | null {
  const params = new URLSearchParams(search);
  if (!params.has('mock')) return null;
  const route = params.get('welcome');
  switch (route) {
    case null:
      return null;
    case 'model':
    case 'phone':
    case 'phone-methods':
      return route;
    default:
      throw new Error(`无效欢迎引导 Mock 地址：welcome=${route}`);
  }
}

export function mockWelcomeUrl(href: string, route: MockWelcomeRoute | null): URL {
  const url = new URL(href);
  if (route === null) url.searchParams.delete('welcome');
  else url.searchParams.set('welcome', route);
  return url;
}
