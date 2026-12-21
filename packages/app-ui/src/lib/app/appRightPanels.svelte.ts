import type { DockTab } from '@ririv/shared-kit-svelte';
import { type RightPanelContribution, type RightPanelViewProps, UiSlot, type UiSlotRegistration } from "@ririv/app-plugin-runtime";
import { appView, type RightPanelTab } from "$lib/stores/appState.svelte";
import { getLocale } from "$lib/paraglide/runtime.js";
import type { RightPanelControl, RightPanelEntry, RightPanelInputMode } from "$lib/plugins/rightPanels";
import type { AppRuntime } from './appRuntime.svelte';
import type { AppStartup } from './appStartup.svelte';
import type { SessionStatePayload } from '$lib/types';

export type AppDockTab = DockTab<string> &
  RightPanelTab & {
    contribution: RightPanelContribution;
    content: UiSlotRegistration<typeof UiSlot.RightPanelContent>;
  };

type RightPanelOptions = {
  readSession: () => SessionStatePayload | null;
  readInputMode: () => RightPanelInputMode;
  canSwipeOpen: () => boolean;
};

/** 一个停靠区域的插件贡献、标签页和添加菜单。 */
export function createAppRightPanels(runtime: AppRuntime, startup: AppStartup, options: RightPanelOptions) {
  const { pluginRuntime, workspacePluginApi } = runtime;
  const pluginRevision = $derived(startup.pluginRevision);
  const pluginStartup = $derived(runtime.pluginStartup);

  let rightPanelTabs = $derived.by<AppDockTab[]>(() => {
    void pluginRevision;
    if (pluginStartup.type !== 'ready') return [];
    if (appView.rightPanel.status !== 'open') return [];

    return appView.rightPanel.tabs.flatMap((tab) => {
      const contribution = pluginRuntime.contributions.getRightPanel(tab.contributionId);
      if (!contribution) return [];
      const content = pluginRuntime.uiSlots.get(
        contribution.content.name,
        contribution.content.entryId,
      );
      if (!content) {
        throw new Error(
          `右侧面板 Slot 条目不存在：${contribution.content.name}:${contribution.content.entryId}`,
        );
      }
      const title = getLocale() === 'zh' ? contribution.title.zh : contribution.title.en;
      return [
        {
          ...tab,
          kind: contribution.id,
          title: tab.instance === 1 ? title : `${title} ${tab.instance}`,
          closable: true,
          contribution,
          content,
        },
      ];
    });
  });
  let rightPanelViewProps = $derived<RightPanelViewProps>({
    activeWorkspaceRoot: options.readSession()?.sessionItem.cwd ?? null,
    workspace: workspacePluginApi,
  });
  let rightPanelContributions = $derived.by<RightPanelContribution[]>(() => {
    void pluginRevision;
    if (pluginStartup.type !== 'ready') return [];
    return pluginRuntime.contributions.listRightPanels();
  });
  function toRightPanelEntry(contribution: RightPanelContribution): RightPanelEntry {
    return {
      id: contribution.id,
      title: getLocale() === 'zh' ? contribution.title.zh : contribution.title.en,
      icon: contribution.icon,
    };
  }
  let chatRightPanel = $derived.by<RightPanelControl | null>(() => {
    if (rightPanelContributions.length === 0) return null;
    return {
      panels: rightPanelContributions.map(toRightPanelEntry),
      open: appView.rightPanel.status === 'open',
      inputMode: options.readInputMode(),
      canSwipeOpen: options.canSwipeOpen(),
      onOpen: openRightPanelContribution,
      onClose: () => appView.closeRightPanel(),
    };
  });
  // 「+」可选的面板：允许多开的随时可加；单实例的只有尚未打开时才可加。
  let addableRightPanels = $derived(
    rightPanelContributions.filter(
      (contribution) => contribution.allowMultiple || !appView.isRightPanelOpen(contribution.id),
    ),
  );
  let isRightPanelAddMenuOpen = $state(false);
  let rightPanelAddTrigger = $state<HTMLElement>();
  function openRightPanelContribution(contributionId: string): void {
    const contribution = rightPanelContributions.find((item) => item.id === contributionId);
    if (!contribution) {
      throw new Error(`右侧面板贡献不存在：${contributionId}`);
    }
    if (contribution.allowMultiple) {
      appView.createRightPanelTab(contribution.id, contribution.allowMultiple);
      return;
    }
    appView.openRightPanel(contribution.id, contribution.allowMultiple);
  }

  function addRightPanelTab(trigger: HTMLElement): void {
    if (addableRightPanels.length === 1) {
      openRightPanelContribution(addableRightPanels[0].id);
      return;
    }
    rightPanelAddTrigger = trigger;
    isRightPanelAddMenuOpen = !isRightPanelAddMenuOpen;
  }

  return {
    get tabs() { return rightPanelTabs; },
    get viewProps() { return rightPanelViewProps; },
    get control() { return chatRightPanel; },
    get addable() { return addableRightPanels; },
    get menuOpen() { return isRightPanelAddMenuOpen; },
    get addTrigger() { return rightPanelAddTrigger; },
    closeAddMenu() { isRightPanelAddMenuOpen = false; },
    addRightPanelTab, openRightPanelContribution, toRightPanelEntry,
  };
}

export type AppRightPanels = ReturnType<typeof createAppRightPanels>;
