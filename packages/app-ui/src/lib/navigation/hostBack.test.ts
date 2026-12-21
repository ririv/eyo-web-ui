// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { appView } from '$lib/stores/appState.svelte';
import { createHostNavigation, installHostNavigation } from './hostBack';

it('左缘返回先关浮层，再逐级返回；聊天根页保留手势给侧栏', () => {
  let overlayOpen = true;
  const dismiss = vi.fn(() => {
    if (!overlayOpen) return false;
    overlayOpen = false;
    return true;
  });
  const navigation = createHostNavigation(
    () => overlayOpen,
    dismiss,
    () => appView.canNavigateUp ? () => { appView.navigateUp(); } : null,
  );
  const uninstall = installHostNavigation(window, navigation);
  try {
    appView.switchToPlugins('mcp');
    appView.openPluginDetail('mcp', 'server:filesystem');
    expect(window.WebUiNavigation?.canGoBack()).toBe(true);
    expect(window.WebUiNavigation?.back()).toBe(true);
    expect(appView.pluginDetail).toBe('server:filesystem');
    expect(overlayOpen).toBe(false);

    expect(navigation.back()).toBe(true);
    expect(appView.pluginDetail).toBeNull();
    expect(appView.activePluginTab).toBe('mcp');
    expect(window.location.hash).toBe('#/plugins/mcp');
    expect(navigation.back()).toBe(true);
    expect(window.location.hash).toBe('#/chat');
    expect(navigation.canGoBack()).toBe(false);
    expect(navigation.back()).toBe(false);
  } finally {
    uninstall();
    appView.switchToChat(true);
  }
});
