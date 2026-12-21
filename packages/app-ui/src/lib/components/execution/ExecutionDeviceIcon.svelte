<script lang="ts">
  import { appleIconUrl, linuxIconUrl, SvgIcon, windowsIconUrl } from '@ririv/icons';
  import type { ExecutionEnvironment } from '$lib/executionProviders/executionEnvironment';
  import ExecutionEnvironmentIcon from './ExecutionEnvironmentIcon.svelte';

  /** Shows the reported OS when identifying an SSH device, not when marking a project. */
  let { environment, platformOs, size = 15 }: {
    environment: ExecutionEnvironment;
    platformOs?: string;
    size?: number;
  } = $props();

  const systemIcon = $derived.by(() => {
    if (environment.type !== 'ssh') return null;
    switch (platformOs) {
      case 'macos': return appleIconUrl;
      case 'linux': return linuxIconUrl;
      case 'windows': return windowsIconUrl;
      default: return null;
    }
  });
</script>

{#if systemIcon}
  <SvgIcon src={systemIcon} {size} class="shrink-0" />
{:else}
  <ExecutionEnvironmentIcon {environment} {size} />
{/if}
