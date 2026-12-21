<script lang="ts">
  import { FROSTED_GLASS_EFFECT_CLASS } from '@ririv/shared-kit';
  import { FLOATING_PANEL_MATERIAL } from '$lib/styles/floatingPanelMaterial';
  import { revealPageBackdrop, type PageTransitionParams } from '$lib/navigation/viewTransition';

  let { visible, motion, preview }: { visible: boolean; motion: PageTransitionParams; preview: boolean } = $props();
</script>

{#if visible}
  <!-- 放在壁纸之上、页面之下。滑动时只裁切可见区，不对着移动的旧页面采样。 -->
  <div class="contents" data-back-swipe-material={preview ? '' : undefined}>
    <div
      class="pointer-events-none absolute inset-0 z-[-1] {FROSTED_GLASS_EFFECT_CLASS}"
      aria-hidden="true"
      data-navigation-page-material
      style:background-color={FLOATING_PANEL_MATERIAL.background}
      style:--glass-surface-backdrop-filter={FLOATING_PANEL_MATERIAL.backdropFilter}
      transition:revealPageBackdrop={motion}
    ></div>
  </div>
{/if}
