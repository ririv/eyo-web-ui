<script lang="ts">
  import RightPanelSurface from './RightPanelSurface.svelte';
  import { DockPanel } from '@ririv/shared-kit-svelte';
  import PluginRenderer from '@ririv/app-plugin-runtime/src/svelte/PluginRenderer.svelte';
  import { appView } from "$lib/stores/appState.svelte";
  import * as m from "$lib/paraglide/messages.js";
  import RightPanelMenu from "$lib/components/plugins/RightPanelMenu.svelte";
  import { type PluginInfrastructureState } from "$lib/startup/pluginInfrastructure";
  import type { AppRightPanels, AppDockTab } from './appRightPanels.svelte';

  let { dock, split, pluginStartup }: {
    dock: AppRightPanels;
    split: boolean;
    pluginStartup: PluginInfrastructureState;
  } = $props();

  const item = $derived.by(() => {
    const panel = appView.rightPanel;
    if (pluginStartup.type !== 'ready' || panel.status !== 'open') return null;
    const tabs = dock.tabs;
    const active = tabs.find(tab => tab.id === panel.activeTabId);
    return active ? { active, tabs } : null;
  });
</script>

<RightPanelSurface {item} {split} label={(panel) => panel.active.title}
  onClose={() => appView.closeRightPanel()} onEscape={() => dock.menuOpen ? dock.closeAddMenu() : appView.closeRightPanel()}>
  {#snippet children(panel)}
    <DockPanel
      tabs={panel.tabs}
      activeTabId={panel.active.id}
      onBack={() => appView.closeRightPanel()}
      onActivate={(tab: AppDockTab) => appView.activateRightPanelTab(tab.id)}
      onClose={(tab: AppDockTab) => appView.closeRightPanelTab(tab.id)}
      onAdd={dock.addable.length > 0 ? dock.addRightPanelTab : undefined}
      closeLabel={(tab: AppDockTab) => m.right_panel_close_tab({ title: tab.title })}
      addLabel={m.right_panel_add_tab()}
      backLabel={m.right_panel_back()}
    >
      {#snippet tabContent(tab: AppDockTab)}
        <PluginRenderer
          renderer={tab.contribution.icon}
          renderProps={{ size: 14, className: 'shrink-0' }}
          tag="span"
          className="flex shrink-0"
        />
        <span class="truncate">{tab.title}</span>
      {/snippet}

      {#snippet content(tab: AppDockTab)}
        <PluginRenderer
          renderer={tab.content.renderer}
          renderProps={dock.viewProps}
          className="h-full min-h-0 w-full"
        />
      {/snippet}
    </DockPanel>
    <RightPanelMenu
      open={dock.menuOpen}
      panels={dock.addable.map(dock.toRightPanelEntry)}
      triggerElement={dock.addTrigger}
      portalTarget={dock.addTrigger?.closest<HTMLElement>('[role="dialog"]') ?? undefined}
      onSelect={dock.openRightPanelContribution}
      onClose={dock.closeAddMenu}
    />
  {/snippet}
</RightPanelSurface>
