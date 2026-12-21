<script lang="ts">
  import { Monitor, Server, Smartphone, Tablet } from '@lucide/svelte';
  import { sshIconUrl, SvgIcon } from '@ririv/icons';
  import { MediaQuery } from 'svelte/reactivity';
  import type { ExecutionEnvironment } from '$lib/executionProviders/executionEnvironment';
  import { appPlatform } from '$lib/stores/appPlatform.svelte';
  import { localDeviceKind } from './localDeviceKind';

  /** Identifies the environment type. An SSH project badge does not represent the machine's OS. */
  let {
    environment,
    size = 15,
  }: {
    environment: ExecutionEnvironment;
    size?: number;
  } = $props();

  const coarsePointer = new MediaQuery('pointer: coarse');
  const deviceKind = $derived(
    environment.type === 'local'
      ? localDeviceKind(appPlatform.os, {
          width: screen.width,
          height: screen.height,
          coarsePointer: coarsePointer.current,
        })
      : null,
  );

</script>

{#if deviceKind === 'computer'}
  <Monitor {size} class="shrink-0" />
{:else if deviceKind === 'tablet'}
  <Tablet {size} class="shrink-0" />
{:else if deviceKind === 'phone' || environment.type === 'termux'}
  <Smartphone {size} class="shrink-0" />
{:else if environment.type === 'ssh'}
  <SvgIcon src={sshIconUrl} {size} class="shrink-0" />
{:else}
  <Server {size} class="shrink-0" />
{/if}
