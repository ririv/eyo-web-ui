<script lang="ts">
  import { cubicOut } from 'svelte/easing';
  import { slide } from 'svelte/transition';
  import { Check, Clock, Loader, RefreshCw } from '@lucide/svelte';
  import { CHAT_ATTENTION_TEXT_CLASS } from '@ririv/agent-ui';
  import { foregroundHover } from '@ririv/shared-kit';
  import { AppListRow, AppTabs, Badge, NEUTRAL_PILL_BADGE_CLASS, useMediaQuery } from '@ririv/shared-kit-svelte';
  import ModelCatalogStatus from '$lib/components/controls/ModelCatalogStatus.svelte';
  import ProviderIcon from '$lib/components/controls/ProviderIcon.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import type { ModelCredentialNotice } from '$lib/settings/chatAccess';
  import type { ProviderModelChoice } from '$lib/settings/modelCatalog';
  import { hasReasoningControls } from '$lib/settings/providerCatalog';
  import {
    APP_GROUP_HEADER_ACTION_CLASS,
    APP_INTERACTIVE_IDLE_CLASS,
    APP_INTERACTIVE_TRANSITION_CLASS,
    APP_PILL_TAB_CLASS,
  } from '$lib/styles/appControls';
  import type { ModelSelectorMenuState } from './modelSelectorState.svelte';
  import type { CloseThen } from '$lib/components/ui/AdaptivePopover.svelte';
  import { filterSelectorSections } from './modelSelectorCatalog';
  import ReasoningEffortSlider from './ReasoningEffortSlider.svelte';

  type Scope = 'model' | 'reasoning' | 'inline';

  let { state, scope, connectionNotice, closeThen, query = '' }: {
    state: ModelSelectorMenuState;
    scope: Scope;
    connectionNotice: ModelCredentialNotice | null;
    closeThen: CloseThen;
    query?: string;
  } = $props();

  const isSaving = $derived(state.saveState === 'saving');
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const motion = $derived({ duration: reduceMotion.matches ? 0 : 180, easing: cubicOut });
  const sections = $derived(filterSelectorSections(state.modelSections, query, m.settings_models_chatgpt()));
</script>

{@render modelOptions(scope)}

{#snippet modelSettings(activeModel: ProviderModelChoice, presentation: 'standalone' | 'inline')}
  {#if activeModel.catalogModel}
    {@const choices = state.serviceTierChoices(activeModel.catalogModel)}
    {@const reasoning = state.reasoningForSelection(activeModel)}
    {#if hasReasoningControls(reasoning) || choices.length > 0}
      <fieldset
        class="m-0 w-full min-w-0 border-0 p-0 {presentation === 'inline'
          ? 'rounded-b-2xl bg-surface-selected' : ''}"
        disabled={isSaving || state.modelSwitch.type !== 'idle'}
        aria-busy={isSaving}
      >
        {#if reasoning.type === 'toggle'}
          <div class="app-list-inset flex items-center justify-between gap-3 py-1.5">
            <span class="text-xs font-medium text-text-tertiary">{m.model_selector_reasoning_short()}</span>
            <AppTabs
              tabClass={APP_PILL_TAB_CLASS}
              indicatorClass="rounded-full"
              ariaLabel={m.model_selector_reasoning()}
              class="rounded-full bg-surface-hover p-0.5"
              value={state.selectedReasoningEffort(activeModel) === reasoning.offEffort ? 'off' : 'default'}
              options={[
                { value: 'default', label: m.model_selector_default() },
                { value: 'off', label: m.reasoning_effort_none() },
              ]}
              onChange={(key: string) => {
                if (key === 'off' || key === 'default')
                  void state.applyModelChange(activeModel, {
                    type: 'reasoning', effort: key === 'off' ? reasoning.offEffort : null,
                  });
              }}
            />
          </div>
        {:else if reasoning.type === 'supported'}
          <div class="py-1">
            <ReasoningEffortSlider
              options={reasoning.options.map((option) => option.reasoningEffort)}
              value={state.selectedReasoningEffort(activeModel)}
              defaultEffort={reasoning.defaultEffort}
              interaction={isSaving ? 'saving' : 'ready'}
              presentation={presentation === 'inline' ? 'inline' : 'full'}
              inset="app-list-inset"
              onCommit={(effort) => state.applyModelChange(activeModel, { type: 'reasoning', effort })}
            />
          </div>
        {/if}

        {#if choices.length > 0}
          {@const selectedChoice = choices.find((c) => state.isCurrentServiceTierChoice(activeModel, c))}
          <div class="app-list-inset flex items-center justify-between gap-3 py-1.5">
            <span class="text-xs font-medium text-text-tertiary">
              {m.model_selector_service_tier()}
            </span>
            <AppTabs
              tabClass={APP_PILL_TAB_CLASS}
              indicatorClass="rounded-full"
              ariaLabel={m.model_selector_service_tier()}
              class="rounded-full bg-surface-hover p-0.5"
              value={selectedChoice ? state.serviceTierValue(selectedChoice) : ''}
              options={choices.map((choice) => ({
                value: state.serviceTierValue(choice),
                label: choice.type === 'standard' ? m.model_selector_standard() : choice.tier.name,
              }))}
              onChange={(key: string) => {
                const choice = choices.find((choice) => state.serviceTierValue(choice) === key);
                if (choice)
                  void state.applyModelChange(activeModel, {
                    type: 'speed',
                    tier: state.serviceTierValue(choice),
                  });
              }}
            />
          </div>
        {/if}
      </fieldset>
    {/if}
  {/if}
{/snippet}

{#snippet modelOptions(scope: Scope)}
  {#if state.readState === 'ready' && (state.errorMessage || state.nextModelState === 'failed')}
    <p role="alert" class="app-list-inset py-1 text-xs text-text-secondary">
      {state.errorMessage ?? m.model_selector_next_failed()}
    </p>
  {/if}
  {#if state.readState === 'loading'}
    <div class="flex items-center gap-2 px-3 py-3 text-[13px] text-text-tertiary">
      <Loader size={14} class="animate-spin" />
      <span>{m.model_selector_loading()}</span>
    </div>
  {:else if state.readState === 'serviceNotReady' || state.readState === 'readFailed'}
    <div class="app-list-inset flex items-center gap-3 py-1">
      <div role="status" class="min-w-0 flex-1 text-xs leading-snug text-text-secondary">
        {state.readState === 'serviceNotReady'
          ? m.model_selector_service_not_ready()
          : m.model_selector_unavailable()}
      </div>
      <button
        class="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium whitespace-nowrap {APP_INTERACTIVE_IDLE_CLASS} {APP_INTERACTIVE_TRANSITION_CLASS} focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none md:min-h-8"
        onclick={state.retryRead}
        type="button"
      >
        <RefreshCw size={14} class="shrink-0" aria-hidden="true" />
        {m.model_selector_reload()}
      </button>
    </div>
  {:else if scope === 'reasoning'}
    {#if state.currentModel}{@render modelSettings(state.currentModel, 'standalone')}{/if}
  {:else if state.modelSections.length === 0}
    <div class="px-3 py-3 text-[13px] text-text-tertiary">
      {state.emptyCatalogState === 'allModelsDisabled'
        ? m.model_selector_all_models_disabled()
        : state.emptyCatalogState === 'allConnectionsDisabled'
          ? m.model_selector_all_connections_disabled()
          : m.model_selector_empty()}
    </div>
  {:else}
    <!-- 保存只是短暂交互锁，不是选项不可用；用原生禁用组阻止重复操作，不触发行的变淡样式。 -->
    <fieldset
      class="m-0 w-full min-w-0 border-0 p-0"
      disabled={isSaving}
      aria-busy={isSaving}
      aria-label={m.model_selector_title()}
    >
      {#if state.currentModelUnavailable}
        <div
          class="border-b border-border-subtle px-3 py-2 text-[12px] leading-snug text-warning"
        >
          {m.model_selector_current_unavailable()}
        </div>
      {/if}

      {#if sections.length === 0}
        <p role="status" class="app-list-inset py-3 text-xs text-text-secondary">
          {m.model_selector_no_matches()}
        </p>
      {/if}
      {#each sections as group, index (group.providerId)}
        {@const entry = group.directory}
        {@const catalogState = entry?.state}
        {@const notice = group.providerId === 'openai' && connectionNotice?.type === 'apiKey'
          ? connectionNotice : null}
        {#if index > 0}
          <hr aria-hidden="true" class="mx-[var(--app-list-inset)] my-1 border-0 border-t border-border-subtle" />
        {/if}
        <div
          class="app-list-inset flex min-h-9 items-center gap-x-1.5 text-xs font-medium text-text-tertiary"
        >
          <div class="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5">
            <span class="flex min-w-0 items-center gap-1.5">
              <ProviderIcon providerId={group.providerId} size={14} />
              <span class="truncate">{group.providerId === 'openai' ? m.settings_models_chatgpt() : group.providerName}</span>
            </span>
            {#if notice}
              <span role="status" class="text-text-secondary">
                {notice.label}
              </span>
            {/if}
            {#if catalogState?.type === 'error' || catalogState?.type === 'refreshFailed'}
              <span aria-hidden="true" data-catalog-failure-summary class={CHAT_ATTENTION_TEXT_CLASS}>
                {catalogState.type === 'refreshFailed'
                  ? m.model_selector_catalog_refresh_failed_short()
                  : m.model_selector_catalog_provider_failed()}
              </span>
            {/if}
          </div>
          {#if entry || notice}
            <div class="ml-auto flex shrink-0 items-center gap-1">
              {#if entry}
                <ModelCatalogStatus
                  state={catalogState}
                  retryControl={{ type: 'icon', label: m.model_selector_catalog_retry_provider({ provider: group.providerName }) }}
                  onRetry={() => state.retryCatalog(entry.target)}
                />
              {/if}
              {#if notice}
                <button
                  type="button"
                  class={APP_GROUP_HEADER_ACTION_CLASS}
                  use:foregroundHover
                  onclick={() => closeThen(() => notice.action.run())}
                >
                  <span data-foreground-tint class={APP_INTERACTIVE_TRANSITION_CLASS}>
                    {notice.type === 'authCheckFailed' ? notice.action.label : m.chat_model_go_to_settings()}
                  </span>
                </button>
              {/if}
            </div>
          {/if}
        </div>
        {#each group.models as model, modelIndex (model.id)}
          {@const selected = state.isCurrentModel(model)}
          {@const progress = state.switchForModel(model)}
          {@const expand = scope === 'inline' && selected && model.catalogModel !== null &&
            (hasReasoningControls(state.reasoningForSelection(model)) || state.serviceTierChoices(model.catalogModel).length > 0)}
          <AppListRow
            class="app-list-row {scope === 'inline'
              ? 'rounded-2xl! [&:has(+[data-selected-model-settings])]:rounded-b-none!'
              : ''} {scope === 'inline' && modelIndex > 0 ? 'mt-0.5' : ''}"
            radius="menu"
            {selected}
            onclick={() => state.applyModelChange(model, { type: 'model' })}
          >
            <span class="flex min-w-0 items-center gap-1.5">
              <span class="truncate font-medium">{model.displayName}</span>
              {#if model.catalogModel?.isDefault}
                <Badge class={NEUTRAL_PILL_BADGE_CLASS}
                  >{m.model_selector_default()}</Badge
                >
              {/if}
            </span>
            {#snippet trailing()}
              <!-- 共用固定的勾选位，切换时不插入提示行，也不让长模型名撑宽弹窗。 -->
              <span class="flex size-3.5 shrink-0 items-center justify-center text-accent">
                {#if progress}
                  <span role="status" class="flex" title={state.modelSwitchLabel}>
                    {#if progress === 'switching'}
                      <Loader size={14} class="motion-safe:animate-spin" aria-hidden="true" />
                    {:else}
                      <Clock size={14} aria-hidden="true" />
                    {/if}
                    <span class="sr-only">{state.modelSwitchLabel}</span>
                  </span>
                {:else if selected}
                  <Check size={14} aria-hidden="true" />
                {/if}
              </span>
            {/snippet}
          </AppListRow>
          {#if expand}
            <!-- Svelte 在收起期间保留旧区块用于动画，并使它不可交互。 -->
            <div
              data-selected-model-settings
              transition:slide={motion}
            >
              {@render modelSettings(model, 'inline')}
            </div>
          {/if}
        {/each}
      {/each}
    </fieldset>
  {/if}
{/snippet}
