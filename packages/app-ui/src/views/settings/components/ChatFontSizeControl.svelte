<script lang="ts">
  import * as m from '$lib/paraglide/messages.js';
  import {
    CHAT_FONT_SIZE_DEFAULT,
    CHAT_FONT_SIZE_MAX,
    CHAT_FONT_SIZE_MIN,
    displayPreferences,
  } from '$lib/stores/displayPreferences.svelte';

  const TICKS = Array.from(
    { length: CHAT_FONT_SIZE_MAX - CHAT_FONT_SIZE_MIN + 1 },
    (_, index) => CHAT_FONT_SIZE_MIN + index,
  );

  function toPercent(size: number) {
    return ((size - CHAT_FONT_SIZE_MIN) / (CHAT_FONT_SIZE_MAX - CHAT_FONT_SIZE_MIN)) * 100;
  }

  let currentPercent = $derived(toPercent(displayPreferences.chatFontSizePx));

  function handleInput(event: Event) {
    displayPreferences.setChatFontSizePx(Number((event.currentTarget as HTMLInputElement).value));
  }
</script>

<div class="px-3 py-3">
  <div class="flex items-center justify-between gap-4">
    <span class="text-sm font-medium text-text-primary">
      {m.settings_general_font_size_body()}
    </span>
    <span class="shrink-0 text-[13px] text-text-muted tabular-nums">
      {displayPreferences.chatFontSizePx}px
    </span>
  </div>

  <div class="relative mt-6 flex items-center gap-3">
    <span class="text-xs leading-none font-semibold text-text-muted select-none">A</span>

    <div class="relative min-w-0 flex-1 px-2">
      {#if displayPreferences.chatFontSizePx !== CHAT_FONT_SIZE_DEFAULT}
        <button
          type="button"
          class="absolute -top-5 z-20 -translate-x-1/2 text-[10px] font-medium text-text-muted transition-colors hover:text-text-primary"
          style={`left: ${toPercent(CHAT_FONT_SIZE_DEFAULT)}%;`}
          onclick={() => displayPreferences.setChatFontSizePx(CHAT_FONT_SIZE_DEFAULT)}
        >
          {m.settings_general_font_size_reset()}
        </button>
      {/if}

      <div
        class="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-surface-active"
      >
        <div class="h-full rounded-full bg-accent" style={`width: ${currentPercent}%;`}></div>
      </div>

      <div class="pointer-events-none absolute inset-x-0 top-1/2 z-10 -translate-y-1/2">
        {#each TICKS as tick (tick)}
          <button
            type="button"
            class="pointer-events-auto absolute top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors {tick ===
            displayPreferences.chatFontSizePx
              ? 'bg-transparent'
              : 'bg-text-muted/50'}"
            style={`left: ${toPercent(tick)}%;`}
            aria-label={`${tick}px`}
            onclick={() => displayPreferences.setChatFontSizePx(tick)}
          ></button>
        {/each}
      </div>

      <div
        class="pointer-events-none absolute top-1/2 z-20 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow-app-control ring-2 ring-surface-muted"
        style={`left: ${currentPercent}%;`}
      ></div>

      <input
        type="range"
        min={CHAT_FONT_SIZE_MIN}
        max={CHAT_FONT_SIZE_MAX}
        step="1"
        value={displayPreferences.chatFontSizePx}
        oninput={handleInput}
        class="chat-font-size-slider"
        aria-label={m.settings_general_font_size()}
      />
    </div>

    <span class="text-base leading-none font-semibold text-text-secondary select-none">A</span>
  </div>
</div>

<style>
  /* 原生 range 只保留命中区域，视觉完全交给上面的自绘轨道与滑块。 */
  .chat-font-size-slider {
    -webkit-appearance: none;
    appearance: none;
    display: block;
    position: relative;
    z-index: 30;
    width: 100%;
    height: 20px;
    margin: 0;
    cursor: pointer;
    background: transparent;
    opacity: 0;
  }

  .chat-font-size-slider::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: 999px;
    background: transparent;
  }

  .chat-font-size-slider::-webkit-slider-thumb {
    -webkit-appearance: none;
    height: 20px;
    width: 20px;
    margin-top: -6px;
    border-radius: 999px;
    background: transparent;
  }

  .chat-font-size-slider:focus-visible {
    outline: none;
  }
</style>
