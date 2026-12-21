import type { BaseClient } from '$lib/appServer/base-client';

export const PHONE_CONTROL_HISTORY_METHOD = 'i-platform/phoneControl/history/list';
export const PHONE_CONTROL_HISTORY_SET_ENABLED_METHOD = 'i-platform/phoneControl/history/setEnabled';
export const PHONE_CONTROL_HISTORY_CLEAR_METHOD = 'i-platform/phoneControl/history/clear';

const operations = [
  'primaryScreenshot', 'primaryUiTree', 'primaryTouch', 'primaryKey', 'displayOpen', 'displayLaunch',
  'displayScreenshot', 'displayUiTree', 'displayTouch', 'displayKey', 'shell',
  'primaryTap', 'primaryLongPress', 'primarySwipe', 'primaryBack', 'primaryHome',
  'displayTap', 'displayLongPress', 'displaySwipe', 'displayBack', 'displayHome',
] as const;
const failureReasons = [
  'authorizationRequired', 'connectionUnavailable', 'screenshotRequired', 'screenshotUnavailable',
  'unsupported', 'timeout', 'commandFailed', 'systemDenied', 'operationFailed',
] as const;
export type PhoneControlFailureReason = (typeof failureReasons)[number];
export type PhoneControlHistoryPoint = { x: number; y: number };
export type PhoneControlHistoryDetail =
  | { type: 'tap'; point: PhoneControlHistoryPoint }
  | { type: 'longPress'; point: PhoneControlHistoryPoint; durationMs: number }
  | { type: 'swipe'; from: PhoneControlHistoryPoint; to: PhoneControlHistoryPoint; durationMs: number }
  | { type: 'key'; code: number; name: string }
  | { type: 'shell'; command: string }
  | { type: 'app'; component: string };

export type PhoneControlHistoryEntry = {
  id: number;
  threadId: string;
  timeMs: number;
  operation: (typeof operations)[number];
  /** 只对带有效参数的操作记录详情；旧记录仍保留原有字段。 */
  detail?: PhoneControlHistoryDetail;
} & (
  | { result: 'succeeded' | 'interrupted' }
  | { result: 'failed'; failureReason: PhoneControlFailureReason }
);
export type PhoneControlHistoryPage = {
  enabled: boolean;
  entries: PhoneControlHistoryEntry[];
  nextCursor: number | null;
};

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function parsePoint(value: unknown): PhoneControlHistoryPoint {
  if (!value || typeof value !== 'object') throw new Error('手机操控记录坐标无效');
  const { x, y } = value as Record<string, unknown>;
  if (typeof x !== 'number' || typeof y !== 'number' ||
      !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1)
    throw new Error('手机操控记录坐标无效');
  return { x, y };
}

function parseDetail(value: unknown): PhoneControlHistoryDetail {
  if (!value || typeof value !== 'object') throw new Error('手机操控记录详情无效');
  const { type, point, from, to, durationMs, code, name, command, component } = value as Record<string, unknown>;
  switch (type) {
    case 'tap':
      return { type, point: parsePoint(point) };
    case 'longPress':
      if (isPositiveInteger(durationMs)) return { type, point: parsePoint(point), durationMs };
      break;
    case 'swipe':
      if (isPositiveInteger(durationMs)) return { type, from: parsePoint(from), to: parsePoint(to), durationMs };
      break;
    case 'key':
      if (typeof code === 'number' && Number.isInteger(code) && code >= 0 && code <= 400 &&
          typeof name === 'string' && name) return { type, code, name };
      break;
    case 'shell':
      if (typeof command === 'string' && command.trim()) return { type, command };
      break;
    case 'app':
      if (typeof component === 'string' && component.trim()) return { type, component };
  }
  throw new Error('手机操控记录详情无效');
}

function parseEntry(value: unknown): PhoneControlHistoryEntry {
  if (!value || typeof value !== 'object') throw new Error('手机操控记录项无效');
  const entry = value as Record<string, unknown>;
  const { id, threadId, timeMs } = entry;
  const operation = operations.find((item) => item === entry.operation);
  if (!isPositiveInteger(id) || typeof threadId !== 'string' || !threadId ||
      !isPositiveInteger(timeMs) || !operation)
    throw new Error('手机操控记录项无效');
  const base = { id, threadId, timeMs, operation, ...('detail' in entry && { detail: parseDetail(entry.detail) }) };
  if (entry.result === 'failed') {
    const failureReason = failureReasons.find((reason) => reason === entry.failureReason);
    if (!failureReason) throw new Error('手机操控失败类别无效');
    return { ...base, result: 'failed', failureReason };
  }
  if ((entry.result === 'succeeded' || entry.result === 'interrupted') && !('failureReason' in entry))
    return { ...base, result: entry.result };
  throw new Error('手机操控结果无效');
}

function parsePage(raw: unknown): PhoneControlHistoryPage {
  if (!raw || typeof raw !== 'object') throw new Error('手机操控记录页面无效');
  const { enabled, entries, nextCursor } = raw as Record<string, unknown>;
  if (typeof enabled !== 'boolean' || !Array.isArray(entries) ||
      (nextCursor !== null && !isPositiveInteger(nextCursor)))
    throw new Error('手机操控记录页面无效');
  return { enabled, entries: entries.map(parseEntry), nextCursor };
}

export async function readPhoneControlHistory(
  client: Pick<BaseClient, 'rpc'>,
  beforeId: number | null,
): Promise<PhoneControlHistoryPage> {
  return parsePage(await client.rpc(PHONE_CONTROL_HISTORY_METHOD, { beforeId }));
}

export async function setPhoneControlHistoryEnabled(client: Pick<BaseClient, 'rpc'>, enabled: boolean) {
  return parsePage(await client.rpc(PHONE_CONTROL_HISTORY_SET_ENABLED_METHOD, { enabled }));
}

export async function clearPhoneControlHistory(client: Pick<BaseClient, 'rpc'>) {
  return parsePage(await client.rpc(PHONE_CONTROL_HISTORY_CLEAR_METHOD));
}
