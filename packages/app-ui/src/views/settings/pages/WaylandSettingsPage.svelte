<script lang="ts">
  import { getContext, onMount } from 'svelte';
  import { MousePointerClick, Pointer, Touchpad } from '@lucide/svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import {
    requestWaylandInputMode,
    WAYLAND_INPUT_MODES,
    type WaylandInputMode,
  } from '$lib/android/waylandInput';
  import * as m from '$lib/paraglide/messages.js';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';

  type PageState =
    | { type: 'loading' }
    | { type: 'readFailed' }
    | { type: 'ready'; mode: WaylandInputMode; save: 'idle' | 'saving' | 'failed' };

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const labels = {
    simulatedTouchscreen: [m.wayland_simulated_touchscreen, m.wayland_simulated_touchscreen_description, MousePointerClick],
    trackpad: [m.wayland_trackpad, m.wayland_trackpad_description, Touchpad],
    directTouch: [m.wayland_direct_touch, m.wayland_direct_touch_description, Pointer],
  } as const;
  let pageState = $state.raw<PageState>({ type: 'loading' });
  let mounted = false;

  onMount(() => {
    mounted = true;
    void load();
    return () => { mounted = false; };
  });

  async function load() {
    pageState = { type: 'loading' };
    try {
      const mode = await requestWaylandInputMode(bridge, { action: 'read' });
      if (mounted) pageState = { type: 'ready', mode, save: 'idle' };
    } catch {
      if (mounted) pageState = { type: 'readFailed' };
    }
  }

  async function select(mode: WaylandInputMode) {
    if (pageState.type !== 'ready' || pageState.save === 'saving' || mode === pageState.mode) return;
    const previous = pageState.mode;
    pageState = { type: 'ready', mode: previous, save: 'saving' };
    try {
      const saved = await requestWaylandInputMode(bridge, { action: 'set', mode });
      if (mounted) pageState = { type: 'ready', mode: saved, save: 'idle' };
    } catch {
      if (mounted) pageState = { type: 'ready', mode: previous, save: 'failed' };
    }
  }
</script>

{#snippet saveError()}
  <span role="alert" class="text-danger">{m.settings_save_failed()}</span>
{/snippet}

<SettingsGroup
  title={m.wayland_input_mode()}
  description={m.wayland_input_mode_description()}
  listRole="group"
  footer={pageState.type === 'ready' && pageState.save === 'failed' ? saveError : undefined}
>
  {#if pageState.type === 'loading'}
    <p role="status" class="px-3 py-4 text-xs text-text-muted">{m.chat_loading()}</p>
  {:else if pageState.type === 'readFailed'}
    <SettingsRow
      title={m.wayland_input_reload()}
      description={m.wayland_input_read_failed()}
      onclick={load}
    />
  {:else}
    {#each WAYLAND_INPUT_MODES as mode (mode)}
      <SettingsRow
        icon={labels[mode][2]}
        title={labels[mode][0]()}
        description={labels[mode][1]()}
        role="select"
        active={pageState.mode === mode}
        disabled={pageState.save === 'saving'}
        onclick={() => void select(mode)}
      />
    {/each}
  {/if}
</SettingsGroup>
