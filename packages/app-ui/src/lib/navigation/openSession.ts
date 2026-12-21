import { safeErrorKind } from '@ririv/shared-kit';
import type { BridgeClient } from '$lib/appServer';
import { appView } from '$lib/stores/appState.svelte';

/** 切换会话后由线程加载器管理历史加载状态，不直接修改已发布的页面快照。 */
export function openSession(bridge: BridgeClient, id: string) {
  appView.switchToChat();
  void bridge.openSession(id).catch((error) => {
    console.error('[Bridge] thread/resume failed', safeErrorKind(error));
  });
}

/** 从浮窗显式返回完整聊天；Android 系统浮窗的会话选择另外通过宿主同步。 */
export async function openFloatingConversation(bridge: BridgeClient, threadId: string | null) {
  appView.switchToChat();
  if (threadId !== null && threadId !== bridge.navigation.activeThreadId)
    await bridge.openSession(threadId);
}
