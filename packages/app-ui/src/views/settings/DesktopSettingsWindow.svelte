<script lang="ts">
  import type { Snippet } from 'svelte';
  import { X } from '@lucide/svelte';
  import { ModalLayer } from '@ririv/shared-kit-svelte';
  import { APP_ICON_BUTTON_CLASS } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';

  let { onClose, children } = $props<{ onClose: () => void; children: Snippet }>();
</script>

<ModalLayer {onClose} closeLabel={m.common_close()} level="window" ariaLabel={m.settings_title()}
  frameClass="app-settings-window-frame"
  panelClass="app-settings-window-panel flex h-[min(76vh,42rem)] w-[min(88vw,56rem)]">
  <button
    type="button"
    data-initial-focus
    aria-label={m.common_close()}
    title={m.common_close()}
    class="absolute top-2 right-3 z-10 flex h-8 w-8 items-center justify-center {APP_ICON_BUTTON_CLASS}"
    onclick={onClose}
  >
    <X size={18} />
  </button>
  {@render children()}
</ModalLayer>

<style>
  /* 浮窗和聊天使用同一个可用高度，不随保持全高的根壳拉伸。 */
  :global(.app-ui-shell[data-ios-keyboard-layout] .app-settings-window-frame) {
    position: absolute;
    container-type: size;
    align-items: flex-end;
    padding-block: 0;
  }

  :global(.app-ui-shell[data-ios-keyboard-viewport] .app-settings-window-frame) {
    block-size: var(--app-ios-keyboard-height);
  }

  :global(.app-ui-shell[data-ios-keyboard-layout] .app-settings-window-panel) {
    --settings-window-height: max(0px, min(76cqh, 42rem, calc(100cqh - 2.5rem)));
    height: var(--settings-window-height);
    margin-block-end: calc(
      (100cqh - var(--settings-window-height)) / 2 * (1 - var(--app-ios-keyboard-progress))
    );
    border-end-start-radius: calc(var(--radius-popover) * (1 - var(--app-ios-keyboard-progress)));
    border-end-end-radius: calc(var(--radius-popover) * (1 - var(--app-ios-keyboard-progress)));
  }
</style>
