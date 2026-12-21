<script lang="ts">
  import { Check, LoaderCircle } from '@lucide/svelte';
  import * as m from '$lib/paraglide/messages.js';
  import type { SystemPermissionState } from '$lib/android/systemPermissions';
  import { APP_INLINE_BUTTON_CLASS } from '$lib/styles/appControls';

  let {
    state,
    /** 授权项名称，用于按钮的无障碍名称，区分同一列表中的多个按钮。 */
    title,
    working,
    disabled = false,
    onGrant,
  }: {
    state: SystemPermissionState;
    title: string;
    working: boolean;
    disabled?: boolean;
    onGrant: () => void;
  } = $props();

  let label = $derived.by(() => {
    if (state.type !== 'missing') return '';
    switch (state.grant) {
      case 'dialog':
        return m.system_permission_grant();
      case 'settings':
        return m.system_permission_open_settings();
      case 'restricted':
        return m.system_permission_open_app_info();
    }
  });
</script>

<!-- 设置行右侧的授权控件：已授权只显示弱化的结果，未授权才给出操作。 -->
{#if state.type === 'granted'}
  <span class="flex shrink-0 items-center gap-1 text-[13px] text-text-muted">
    <Check size={14} />{m.system_permission_granted()}
  </span>
{:else if state.type === 'missing'}
  <button
    type="button"
    class={APP_INLINE_BUTTON_CLASS}
    {disabled}
    aria-label={`${label} · ${title}`}
    onclick={onGrant}
  >
    {#if working}
      <LoaderCircle size={14} class="animate-spin motion-reduce:animate-none" />
    {/if}
    {label}
  </button>
{/if}
