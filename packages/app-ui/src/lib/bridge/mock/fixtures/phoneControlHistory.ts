import type { PhoneControlHistoryEntry } from '$lib/android/phoneControlHistory';

export function createMockPhoneControlHistory(now: number): readonly PhoneControlHistoryEntry[] {
  return Array.from({ length: 54 }, (_, index): PhoneControlHistoryEntry => {
    const base = {
      id: 54 - index,
      threadId: index % 2 === 0 ? 'mock-thread-id' : 'mock-running-thread-id',
      timeMs: now - index * 2200,
    };
    switch (index % 5) {
      case 0:
        return { ...base, operation: 'primaryTap', result: 'succeeded',
          detail: { type: 'tap', point: { x: 0.42, y: 0.68 } } };
      case 1:
        return { ...base, operation: 'displaySwipe', result: 'failed', failureReason: 'screenshotRequired',
          detail: { type: 'swipe', from: { x: 0.52, y: 0.81 }, to: { x: 0.51, y: 0.24 }, durationMs: 320 } };
      case 2:
        return { ...base, operation: 'shell', result: 'interrupted',
          detail: { type: 'shell', command: "getprop ro.build.version.release\nprintf '%s\\n' '检查本机 Android 版本'" } };
      case 3:
        return { ...base, operation: index % 2 ? 'primaryUiTree' : 'displayUiTree', result: 'succeeded' };
      default:
        return { ...base, operation: 'primaryKey', result: 'failed', failureReason: 'authorizationRequired',
          detail: { type: 'key', code: 66, name: 'KEYCODE_ENTER' } };
    }
  });
}
