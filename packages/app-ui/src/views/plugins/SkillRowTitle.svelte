<script lang="ts">
  import { Badge, NEUTRAL_PILL_BADGE_CLASS } from '@ririv/shared-kit-svelte';
  import type { SkillDetailInfo } from '$lib/skills';
  import { skillOriginLabel } from './skillOriginLabel';

  let { skill }: { skill: SkillDetailInfo } = $props();
  let visible = $state(false);

  function whenVisible(node: HTMLElement) {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      visible = true;
      observer.disconnect();
    });
    observer.observe(node);
    return { destroy: () => observer.disconnect() };
  }
</script>

<div use:whenVisible class="flex min-w-0 items-center gap-2">
  <span class="truncate text-sm font-semibold text-text-primary">{skill.displayName}</span>
  {#if visible}
    {#await skill.loadDocument() then doc}
      {#if doc.origin}
        <Badge class={NEUTRAL_PILL_BADGE_CLASS}>{skillOriginLabel(doc.origin)}</Badge>
      {/if}
    {:catch}
      <!-- 列表标题来自目录；文件读取错误在详情中说明，不猜测来源。 -->
    {/await}
  {/if}
</div>
