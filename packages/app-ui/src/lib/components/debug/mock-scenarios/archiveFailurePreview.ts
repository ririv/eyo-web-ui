export type ArchiveFailurePage = 'initial' | 'pagination';
export const MOCK_ARCHIVE_RELOAD = 'debug/archived/reload';

let pending: ArchiveFailurePage | null = null;

// 导航到归档页时尚未挂载；已在归档页时则由事件立即消费。
export function requestMockArchiveFailure(page: ArchiveFailurePage) {
  pending = page;
  window.dispatchEvent(new Event(MOCK_ARCHIVE_RELOAD));
}

export function takeMockArchiveFailure(): ArchiveFailurePage | null {
  const page = pending;
  pending = null;
  return page;
}
