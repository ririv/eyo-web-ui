declare module '*.svelte' {
  import type { ComponentType } from 'svelte';
  const component: ComponentType;
  export default component;
}

import type { WorkspacePreviewHost } from './lib/git/types';
import type { DockedKeyboardTransition } from './lib/viewport/iosKeyboardMotion';
import type { IosSelectionMenu } from './lib/bridge/systemTextSelectionToolbar.svelte';

declare global {
  interface Window {
    codexBridge?: {
      platform?: string;
      onAgentPort?: (callback: (port?: MessagePort) => void) => () => void;
      systemDirectoryPicker?: boolean;
      readThirdPartyNotices?: () => Promise<string>;
      onKeyboardInputModeChange?: (callback: () => void) => () => void;
      onDockedKeyboardTransition?: (callback: (transition: DockedKeyboardTransition) => void) => () => void;
      textSelectionMenu?: IosSelectionMenu;
      composerAccessory?: { postMessage(message: unknown): void };
      composerAttachmentCloudStatus?: import('./lib/bridge/composerAttachments').ComposerCloudStatusReader;
      requestTextInput?: import('./lib/bridge/systemTextInput').SystemTextInput;
      workspacePreview?: WorkspacePreviewHost;
      refreshChatgptAuthTokens?: (payload: {
        reason?: string;
        previousAccountId?: string;
      }) => Promise<{
        accessToken: string;
        chatgptAccountId: string;
        chatgptPlanType?: string | null;
      }>;
    };
  }
}

export {};
