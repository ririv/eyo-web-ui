type ViewportTarget =
  | { type: 'inactive' }
  | { type: 'selected'; threadId: string | null };

/** 副屏只消费主界面已选中的会话；宿主恢复可用后重新同步一次。 */
export function createViewportThreadSelection(publish: (threadId: string | null) => void) {
  let sent: ViewportTarget = { type: 'inactive' };
  return (target: ViewportTarget) => {
    if (target.type === 'inactive') {
      sent = target;
      return;
    }
    if (sent.type === 'selected' && sent.threadId === target.threadId) return;
    sent = target;
    publish(target.threadId);
  };
}
