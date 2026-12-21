export type ViewportActivity = {
  threadId: string;
  status: 'idle' | 'running' | 'unread';
};

/** 完成提醒只在观察到运行结束后产生，查看正文才消费，不因展开输入框消失。 */
export function updateViewportActivity(
  previous: ViewportActivity,
  threadId: string,
  running: boolean,
  reading: boolean,
): ViewportActivity {
  if (running) return { threadId, status: 'running' };
  if (previous.threadId !== threadId || reading) return { threadId, status: 'idle' };
  return { threadId, status: previous.status === 'idle' ? 'idle' : 'unread' };
}
