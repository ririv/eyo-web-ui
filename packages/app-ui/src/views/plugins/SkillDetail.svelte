<script lang="ts">
  import { safeErrorKind } from '@ririv/shared-kit';
  import { Badge, NEUTRAL_PILL_BADGE_CLASS, Switch } from '@ririv/shared-kit-svelte';
  import type { SkillDetailInfo } from '$lib/skills';
  import type { ParsedSkillDocument } from '$lib/skillDocument';
  import { skillOriginLabel } from './skillOriginLabel';
  import SkillIcon from '$lib/components/skills/SkillIcon.svelte';
  import SkillDocument from './SkillDocument.svelte';
  import SkillMetadata from './SkillMetadata.svelte';
  import * as m from '$lib/paraglide/messages.js';

  type DocumentState =
    | { type: 'loading' }
    | { type: 'loaded'; document: ParsedSkillDocument }
    | { type: 'failed' };

  let {
    skill,
    onToggle,
  }: {
    skill: SkillDetailInfo;
    onToggle: (skill: SkillDetailInfo, enabled: boolean) => void;
  } = $props();

  let documentState = $state<DocumentState>({ type: 'loading' });

  const scopeLabel = $derived.by(() => {
    switch (skill.scope) {
      case 'user':
        return m.plugins_skill_scope_user();
      case 'repo':
        return m.plugins_skill_scope_repo();
      case 'system':
        return m.plugins_skill_scope_system();
      case 'admin':
        return m.plugins_skill_scope_admin();
    }
  });

  $effect(() => {
    let active = true;
    documentState = { type: 'loading' };

    void skill.loadDocument()
      .then((document) => {
        if (active) documentState = { type: 'loaded', document };
      })
      .catch((error) => {
        console.error('Failed to load skill document', safeErrorKind(error));
        if (active) documentState = { type: 'failed' };
      });

    return () => {
      active = false;
    };
  });
</script>

<article class="w-full space-y-6" aria-label={skill.displayName}>
  <header class="space-y-4">
    <div class="flex min-w-0 items-start gap-3">
      <div
        class="flex size-12 shrink-0 items-center justify-center overflow-hidden"
      >
        <SkillIcon
          src={skill.iconSrc}
          brandColor={skill.brandColor}
          label={skill.displayName}
          size={skill.iconSrc ? 32 : 24}
          presentation="plain"
        />
      </div>

      <div class="min-w-0 flex-1">
        <h1 class="truncate text-base font-semibold text-text-primary">{skill.displayName}</h1>
        {#if documentState.type === 'loaded'}
          <Badge class={['mt-1.5', NEUTRAL_PILL_BADGE_CLASS]}>
            {documentState.document.origin ? skillOriginLabel(documentState.document.origin) : scopeLabel}
          </Badge>
        {/if}
      </div>

      <Switch
        checked={skill.enabled === true}
        label={m.plugins_toggle_skill({ name: skill.displayName })}
        onChange={(enabled: boolean) => onToggle(skill, enabled)}
      />
    </div>

    {#if skill.documentDescription}
      <p
        class="selectable-content max-w-prose wrap-anywhere whitespace-pre-wrap text-pretty text-sm leading-relaxed text-text-secondary"
      >
        {skill.documentDescription}
      </p>
    {/if}

    {#if documentState.type === 'loaded' && documentState.document.metadata}
      <SkillMetadata metadata={documentState.document.metadata} />
    {/if}
  </header>

  <section class="border-t border-border-subtle pt-5" aria-label={m.plugins_skill_instructions()}>
    {#if documentState.type === 'loading'}
      <div class="space-y-2 py-1" aria-label={m.plugins_skill_loading()}>
        <div class="h-4 w-2/3 animate-pulse rounded bg-surface-muted"></div>
        <div class="h-4 w-full animate-pulse rounded bg-surface-muted"></div>
        <div class="h-4 w-4/5 animate-pulse rounded bg-surface-muted"></div>
      </div>
    {:else if documentState.type === 'failed'}
      <p role="alert" class="py-3 text-center text-sm text-text-muted">
        {m.plugins_skill_load_failed()}
      </p>
    {:else if documentState.document.body.trim().length === 0}
      <p class="py-3 text-center text-sm text-text-muted">{m.plugins_skill_no_instructions()}</p>
    {:else}
      <SkillDocument content={documentState.document.body} documentKey={skill.path} />
    {/if}
  </section>
</article>
