<script lang="ts">
  import { DialogSurface, IconButton } from '@ririv/shared-kit-svelte';
  import type { SketchBoard } from '@ririv/sketch-ui';
  import { X } from '@lucide/svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { settings } from '$lib/stores/settings.svelte';
  import { composerSketchDialog as sketch } from '../sketchDraft.svelte';
  import { composerSketchLabels } from '../composerSketchLabels';

  let { presentation }: { presentation: 'compact' | 'desktop' } = $props();
  let desktopSize = $state<'workspace' | 'fullscreen'>('workspace');
  const size = $derived(presentation === 'desktop' ? desktopSize : 'fullscreen');
  const windowAction = $derived.by(() => {
    if (presentation !== 'desktop') return undefined;
    return desktopSize === 'workspace'
      ? {
          type: 'maximize' as const,
          label: m.sketch_maximize(),
          activate: (): void => {
            desktopSize = 'fullscreen';
          },
        }
      : {
          type: 'restore' as const,
          label: m.sketch_restore_window(),
          activate: (): void => {
            desktopSize = 'workspace';
          },
        };
  });

  // 居中画板的边缘在屏幕安全区内，只有全屏时工具栏才需要避让系统界面。
  const safeArea = $derived(
    size === 'fullscreen'
      ? {
          top: 'var(--app-safe-area-top)',
          right: 'var(--app-safe-area-right)',
          bottom: 'var(--app-safe-area-bottom)',
          left: 'var(--app-safe-area-left)',
        }
      : { top: '0px', right: '0px', bottom: '0px', left: '0px' },
  );
  let board = $state<ReturnType<typeof SketchBoard>>();
  const drawing = $derived(sketch.drawing);
</script>

<DialogSurface
  isOpen={sketch.isOpen}
  title={m.sketch_title()}
  closeLabel={m.common_close()}
  onClose={sketch.close}
  onEscape={() => {
    if (!board?.dismissActiveTool()) sketch.close();
  }}
  onAfterClose={() => {
    if (!sketch.isOpen) desktopSize = 'workspace';
  }}
  {size}
  heading="screenReaderOnly"
  portalTarget="body"
>
  {#await import('@ririv/sketch-ui')}
    {@render status(m.sketch_loading(), 'status')}
  {:then { SketchBoard: Board }}
    {#if drawing}
      <Board
        bind:this={board}
        initial={drawing.sheet}
        scheme={settings.themeScheme}
        initialInk={drawing.ink}
        labels={composerSketchLabels()}
        {safeArea}
        {windowAction}
        onChange={sketch.update}
        onInkChange={sketch.chooseInk}
        onExport={sketch.attach}
        onClose={sketch.close}
      />
    {/if}
  {:catch}
    {@render status(m.sketch_open_failed(), 'alert')}
  {/await}
</DialogSurface>

{#snippet status(message: string, role: 'status' | 'alert')}
  <div
    class="flex items-center justify-between gap-2"
    style:padding-top={`calc(${safeArea.top} + 0.5rem)`}
    style:padding-right={`calc(${safeArea.right} + 0.75rem)`}
    style:padding-left={`calc(${safeArea.left} + 0.75rem)`}
  >
    <p {role} class="text-sm {role === 'alert' ? 'text-danger' : 'text-text-secondary'}">
      {message}
    </p>
    <IconButton title={m.common_close()} size="xl" onclick={sketch.close}>
      <X size={18} aria-hidden="true" />
    </IconButton>
  </div>
{/snippet}
