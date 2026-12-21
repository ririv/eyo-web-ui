<script lang="ts">
  import { MorphingGlyph } from '@ririv/agent-ui';

  // 将三个图标的可见外形对齐到同一个槽位，形变时不改变 SVG 或按钮的大小。
  const outlines = {
    send: 'M12 3.74Q12.52 3.74 12.89 4.11l7 7a1.25 1.25 0 1 1-1.77 1.77l-4.87-4.86V19a1.25 1.25 0 0 1-2.5 0V8.02L5.88 12.88a1.25 1.25 0 1 1-1.77-1.77l7-7Q11.48 3.74 12 3.74Z',
    stop: 'M12 5.9h4.1a2 2 0 0 1 2 2v8.2a2 2 0 0 1-2 2H7.9a2 2 0 0 1-2-2V7.9a2 2 0 0 1 2-2Z',
    continue: 'M12 6.06 20.33 10.79a1.4 1.4 0 0 1 0 2.42l-12.5 7.1a2.15 2.15 0 0 1-3.23-1.86V5.55a2.15 2.15 0 0 1 3.23-1.86Z',
  } as const;

  let { action }: { action: keyof typeof outlines } = $props();
</script>

<MorphingGlyph path={outlines[action]} class="relative z-10 size-[21px] md:size-4" />
