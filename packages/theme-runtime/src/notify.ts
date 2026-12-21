/**
 * 逐个通知监听器；单个监听器抛错不阻断其余投影，错误异步重新抛出以保留报告。
 */
export function notifyListeners<Value>(
  listeners: Iterable<(value: Value) => void>,
  value: Value,
): void {
  for (const listener of [...listeners]) {
    try {
      listener(value);
    } catch (error) {
      queueMicrotask(() => {
        throw error;
      });
    }
  }
}
