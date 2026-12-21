<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Switch } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { APP_ACTION_CONTROL_MUTED_CLASS } from '$lib/styles/appControls';
  import type { PluginPackageInfo } from '$lib/plugins/pluginPackageInfo';
  import PluginBuiltInBadge from './PluginBuiltInBadge.svelte';

  let { info, leading, checked, disabled, onChange, onOpenInfo, children }: {
    info: PluginPackageInfo;
    leading: Snippet;
    checked: boolean;
    disabled: boolean;
    onChange: (value: boolean) => void;
    onOpenInfo: () => void;
    children?: Snippet;
  } = $props();
</script>

<article class="w-full space-y-6" aria-label={info.name}>
  <header class="flex min-w-0 items-start gap-3">
    <div class="flex size-12 shrink-0 items-center justify-center text-text-secondary">
      {@render leading()}
    </div>
    <div class="min-w-0 flex-1">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h1 class="break-words text-base font-semibold text-text-primary">{info.name}</h1>
        {#if info.source === 'builtIn'}<PluginBuiltInBadge />{/if}
      </div>
      {#if info.description}
        <p class="selectable-content mt-1 whitespace-pre-wrap break-words text-sm leading-5 text-text-secondary">
          {info.description}
        </p>
      {/if}
    </div>
    <div class="flex shrink-0 flex-col items-center gap-1">
      <Switch controlled {checked} {disabled} label={m.plugins_toggle_app_plugin({ name: info.name })} {onChange} />
      <button
        type="button"
        class="touch-target {APP_ACTION_CONTROL_MUTED_CLASS}"
        onclick={onOpenInfo}
      >{m.plugins_package_info()}</button>
    </div>
  </header>
  {@render children?.()}
</article>
