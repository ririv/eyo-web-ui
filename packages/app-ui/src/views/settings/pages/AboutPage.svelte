<script lang="ts">
  import { githubIconUrl, SvgIcon, xSocialIconUrl } from '@ririv/icons';
  import { appView } from '$lib/stores/appState.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { APP_INTERACTIVE_TRANSITION_CLASS } from '$lib/styles/appControls';
  import appIcon from '../../../assets/app-icon.png';
  import { useAboutLink } from './aboutLinks';

  const open = useAboutLink();
  const project = 'https://github.com/ririv/Eyo';
  const acknowledgement = $derived(m.about_acknowledgement({ codex: '{codex}', others: '{others}' })
    .split(/(\{codex\}|\{others\})/));
</script>

{#snippet profile(icon: string, label: string, handle: string, url: string)}
  <button
    type="button"
    class="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-surface-translucent px-4 text-sm font-medium text-text-primary hover:bg-surface-hover active:bg-surface-active {APP_INTERACTIVE_TRANSITION_CLASS}"
    onclick={() => open(url)}
  >
    <SvgIcon src={icon} size={17} />
    <span class="sr-only">{label}</span>
    {handle}
  </button>
{/snippet}

<article class="mx-auto flex max-w-md flex-col items-center text-center">
  <header class="flex flex-col items-center pt-[clamp(2rem,9dvh,6rem)]">
    <div class="brand relative grid size-32 place-items-center">
      <svg class="relative size-24 dark:invert" viewBox="103 140 197 240" aria-hidden="true">
        <image href={appIcon} width="432" height="432" />
      </svg>
      <svg class="absolute -right-2 top-0 size-9 text-accent" viewBox="0 0 36 36" fill="currentColor" aria-hidden="true">
        <path d="M12 9Q13 20 23 21Q13 22 12 33Q11 22 1 21Q11 20 12 9" />
        <path d="M27 0Q28 6 34 7Q28 8 27 14Q26 8 20 7Q26 6 27 0" opacity=".65" />
      </svg>
    </div>
    <h2 class="text-[2rem] font-semibold leading-tight tracking-tight text-text-primary">Eyo</h2>
  </header>

  <div class="mt-7 flex flex-wrap justify-center gap-3">
    {@render profile(githubIconUrl, m.about_project(), 'ririv/Eyo', project)}
    {@render profile(xSocialIconUrl, m.about_author(), '@ririvnow', 'https://x.com/ririvnow')}
  </div>

  <footer class="mt-[clamp(3rem,9dvh,6rem)]">
    <p class="text-balance text-sm leading-relaxed text-text-tertiary">
      {#each acknowledgement as part}
        {#if part === '{codex}'}
          <button type="button" class="text-accent hover:underline"
            onclick={() => open('https://github.com/openai/codex')}>OpenAI Codex</button>
        {:else if part === '{others}'}
          <button type="button" class="text-accent hover:underline"
            onclick={() => appView.openThirdPartyLicenses()}>{m.about_other_software()}</button>
        {:else}
          {part}
        {/if}
      {/each}
    </p>
    <div class="flex flex-wrap items-center justify-center gap-x-2 text-xs text-text-muted">
      <span>Copyright 2026-present ririv</span>
      <span aria-hidden="true">·</span>
      <button type="button" class="min-h-11 hover:underline" onclick={() => open(project + '/blob/main/LICENSE')}>
        <span class="sr-only">{m.about_license()}</span>
        Apache-2.0
      </button>
    </div>
  </footer>
</article>

<style>
  .brand::before {
    content: '';
    position: absolute;
    inset: -50%;
    background: radial-gradient(closest-side, color-mix(in srgb, var(--color-accent) 12%, transparent), transparent);
    pointer-events: none;
  }
</style>
