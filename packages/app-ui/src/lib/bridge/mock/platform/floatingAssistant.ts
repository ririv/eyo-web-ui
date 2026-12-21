import type { FloatingAssistantStatus } from '$lib/android/floatingAssistant';
import { parseFloatingConversation, type DisplayedConversation } from '$lib/bridge/phoneFloating.svelte';

/** 只模拟偏好开关，不创建悬浮窗；悬浮窗权限跟随系统权限 Mock 中的「悬浮窗」。 */
export class MockFloatingAssistant {
  private enabled = true;
  private selection: DisplayedConversation = { revision: 0, conversation: { type: 'unselected' } };

  constructor(private overlayGranted: () => boolean = () => false) {}

  handle(params?: Record<string, unknown>): FloatingAssistantStatus | DisplayedConversation {
    switch (params?.action) {
      case 'state':
      case 'restore':
        break;
      case 'enable':
        if (!this.overlayGranted()) throw new Error('Mock: 请先允许悬浮窗权限');
        this.enabled = true;
        break;
      case 'disable':
        this.enabled = false;
        break;
      case 'readConversation':
        return this.selection;
      case 'selectConversation':
        this.selection = { revision: this.selection.revision + 1, conversation: parseFloatingConversation(params.conversation) };
        return this.selection;
      default:
        throw new Error('Mock: 未知悬浮助手操作');
    }
    return { enabled: this.enabled, permissionGranted: this.overlayGranted() };
  }
}
