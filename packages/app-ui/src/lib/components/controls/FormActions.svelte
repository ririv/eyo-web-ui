<script lang="ts">
  import type { Snippet } from 'svelte';
  import {
    APP_FORM_PRIMARY_ACTION_CLASS,
    APP_FORM_SECONDARY_ACTION_CLASS,
  } from '$lib/styles/appControls';

  let {
    disabled = false,
    onclick,
    secondary,
    children,
    feedback,
  }: {
    disabled?: boolean;
    onclick: () => void;
    secondary?: { label: string; onclick: () => void; disabled?: boolean };
    children: Snippet;
    feedback?: Snippet;
  } = $props();
</script>

<!-- 只统一表单操作的布局和样式；保存、取消与反馈状态由业务调用方持有。 -->
<div class="space-y-2">
  <div class="grid gap-3 {secondary ? 'grid-cols-2' : 'grid-cols-1'} md:flex md:justify-end">
    {#if secondary}
      <button
        type="button"
        class={APP_FORM_SECONDARY_ACTION_CLASS}
        disabled={secondary.disabled ?? false}
        onclick={secondary.onclick}>{secondary.label}</button
      >
    {/if}
    <button type="button" class={APP_FORM_PRIMARY_ACTION_CLASS} {disabled} {onclick}>
      {@render children()}
    </button>
  </div>
  {@render feedback?.()}
</div>
