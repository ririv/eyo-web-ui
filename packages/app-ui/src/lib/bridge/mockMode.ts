/** 静态 Mock 由构建目标显式选定，普通成品不接受查询参数开启 Mock。 */
export const isMock =
  typeof window !== 'undefined' &&
  (import.meta.env.MODE === 'mock' ||
    (import.meta.env.DEV && new URLSearchParams(window.location.search).has('mock')));
