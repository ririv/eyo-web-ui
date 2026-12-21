<script lang="ts">
  import { getContext, untrack } from 'svelte';
  import { CircleAlert, Clock, Loader, Settings } from '@lucide/svelte';
  import { CHAT_ATTENTION_TEXT_CLASS } from '@ririv/agent-ui';
  import { IconButton, PopoverScrollArea, Skeleton, useMediaQuery } from '@ririv/shared-kit-svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import type { NativeControl, NativeControlPublisher } from '$lib/bridge/nativeEditor.svelte';
  import ModelPickerIcon from '$lib/components/controls/ModelPickerIcon.svelte';
  import ProviderIcon from '$lib/components/controls/ProviderIcon.svelte';
  import SearchField from '$lib/components/controls/SearchField.svelte';
  import AdaptivePopover, { type AdaptivePopoverForm, type CloseThen } from '$lib/components/ui/AdaptivePopover.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { appView } from '$lib/stores/appState.svelte';
  import type { ComposerModelSnapshot, ModelCredentialNotice } from '$lib/settings/chatAccess';
  import { SPLIT_LAYOUT_MEDIA_QUERY } from '$lib/viewport/layoutMode';
  import ModelSelectorMenu from './ModelSelectorMenu.svelte';
  import ReasoningEffortIcon from './ReasoningEffortIcon.svelte';
  import { reasoningEffortLabel } from './reasoningEffort';
  import { createModelSelectorState } from './modelSelectorState.svelte';
  import { createModelSelectorSearch } from './modelSelectorSearch.svelte';
  import ComposerToolbarSlot from '../composer/controls/ComposerToolbarSlot.svelte';

  const TRIGGER_BASE_CLASS = `flex items-center justify-center text-text-secondary transition-colors select-none hover:bg-surface-hover disabled:cursor-default disabled:hover:bg-transparent`;
  const TRIGGER_CLASS = `${TRIGGER_BASE_CLASS} h-10 gap-1.5 rounded-full px-2.5 text-[13px] font-medium whitespace-nowrap md:h-auto md:min-h-[26px] md:justify-start md:rounded-xl md:py-1`;
  const COMPACT_TRIGGER_CLASS = `${TRIGGER_BASE_CLASS} h-10 w-10 shrink-0 rounded-full p-0`;
  const TRIGGER_OPEN_CLASS = 'bg-surface-selected';
  const POPOVER_CLASS = 'w-max max-w-[calc(100vw-2rem)] min-w-[180px] sm:max-w-[320px]';
  const MODEL_POPOVER_MAX_HEIGHT = '352px';

  let {
    threadId = null,
    nativeControl,
    onModelSnapshot,
    connectionNotice = null,
  }: {
    threadId?: string | null;
    nativeControl?: NativeControlPublisher;
    onModelSnapshot?: (snapshot: ComposerModelSnapshot) => void;
    connectionNotice?: ModelCredentialNotice | null;
  } = $props();

  /**
   * 菜单内容范围：宽屏拆成模型、推理两个按钮各自弹出；窄屏与原生宿主合并为一个菜单。
   */
  type MenuScope = 'all' | 'model' | 'reasoning';
  const isWideViewport = useMediaQuery(SPLIT_LAYOUT_MEDIA_QUERY);
  let openMenu = $state<MenuScope | null>(null);
  let triggerElement = $state<HTMLButtonElement>();
  let reasoningTriggerElement = $state<HTMLButtonElement>();
  const sheetScrollMemory = { top: 0 };

  const model = createModelSelectorState(getContext<BridgeClient>(BRIDGE_CONTEXT_KEY), {
    threadId: () => threadId,
    onSnapshot: (snapshot) => onModelSnapshot?.(snapshot),
    onModelApplied: () => {
      // 合并抽屉保留，宽屏的独立模型菜单在切换成功后关闭。
      if (openMenu === 'model') closeMenu();
    },
  });
  const search = createModelSelectorSearch({
    isOpen: () => openMenu === 'model' || openMenu === 'all',
    hasModels: () => model.menu.readState === 'ready' &&
      model.menu.modelSections.some((section) => section.models.length > 0),
  });
  const isLoading = $derived(model.isLoading);
  const currentModel = $derived(model.currentModel);
  const switchLabel = $derived(model.menu.modelSwitchLabel);
  const isSwitching = $derived(model.menu.modelSwitch.type === 'switching');
  const hasReasoning = $derived(model.hasReasoning);
  const visibleReasoningEffort = $derived(model.visibleReasoningEffort);
  const visibleReasoningOptions = $derived(model.visibleReasoningOptions);
  const reasoningIconEffort = $derived(
    model.hasReasoningToggle && visibleReasoningEffort !== null ? 'none' : visibleReasoningEffort,
  );
  const buttonLabel = $derived(isLoading
    ? m.model_selector_loading()
    : model.currentModel?.displayName ?? m.model_selector_title());
  let buttonReasoningLabel = $derived(
    !isLoading && hasReasoning
      ? reasoningIconEffort !== null
        ? reasoningEffortLabel(reasoningIconEffort)
        : model.hasReasoningToggle
          ? m.model_selector_default()
          : m.model_selector_reasoning_unset()
      : null,
  );
  let credentialNotice = $derived(
    model.currentProviderId === 'openai' &&
      (connectionNotice?.type === 'accountRequired' || connectionNotice?.type === 'authCheckFailed')
      ? connectionNotice
      : null,
  );
  const readNotice = $derived(
    model.menu.readState === 'serviceNotReady' ? m.model_selector_service_not_ready()
      : model.menu.readState === 'readFailed' ? m.model_selector_unavailable() : null,
  );
  const modelButtonTooltip = $derived(readNotice ?? switchLabel ?? credentialNotice?.label ?? buttonLabel);
  const modelButtonLabel = $derived(`${m.model_selector_title()}：${readNotice ??
    (switchLabel ? `${buttonLabel} · ${switchLabel}`
      : credentialNotice ? `${buttonLabel} · ${credentialNotice.label}` : buttonLabel)}`);

  function closeMenu() {
    if (openMenu === 'all' && search.filtered) sheetScrollMemory.top = search.unfilteredTop;
    openMenu = null;
  }

  function dismissMenu(scope: MenuScope) {
    // 旧菜单退场时仍可能收到外部点击，不能把刚打开的另一个菜单关掉。
    if (openMenu === scope) closeMenu();
  }

  function toggleMenu(scope: MenuScope) {
    if (isLoading) return;

    if (openMenu === scope) closeMenu();
    else {
      search.reset();
      openMenu = scope;
    }
  }

  $effect(() => {
    if (!nativeControl) return;
    const control: NativeControl = {
      type: 'action',
      id: 'models',
      section: 'toolbar',
      label: readNotice ? modelButtonLabel
        : switchLabel ? `${switchLabel} · ${buttonLabel}`
        : credentialNotice ? m.chat_model_attention_label({ model: buttonLabel })
          : buttonReasoningLabel ? `${buttonLabel} · ${buttonReasoningLabel}` : buttonLabel,
      icon: readNotice ? 'circle-alert' : undefined,
      showLabel: readNotice === null,
      enabled: !isLoading && (!model.isSaving || switchLabel !== null),
      run: () => toggleMenu('all'),
    };
    untrack(() => nativeControl?.(control));
  });
</script>

{#if !nativeControl}
  {#if isWideViewport.matches}
    <div class="flex items-center">
      <ComposerToolbarSlot>
        <button
          bind:this={triggerElement}
          class="{TRIGGER_CLASS} {openMenu === 'model' ? TRIGGER_OPEN_CLASS : ''}"
          onclick={() => toggleMenu('model')}
          type="button"
          disabled={isLoading}
          aria-busy={isLoading || isSwitching}
          aria-label={isLoading ? m.model_selector_title() : modelButtonLabel}
          aria-expanded={openMenu === 'model'}
          title={modelButtonTooltip}
        >
          {#if isLoading}
            <Skeleton class="h-3.5 w-20 shrink-0" />
          {:else if readNotice}
            {@render attentionIcon(15)}
          {:else}
            {#if switchLabel}
              {@render switchIcon(15)}
            {:else if credentialNotice}
              {@render attentionIcon(15)}
            {:else if currentModel}
              <ProviderIcon providerId={currentModel.providerId} size={15} />
            {:else}
              <ModelPickerIcon size={15} />
            {/if}
            <span class="max-w-[120px] truncate">{buttonLabel}</span>
          {/if}
        </button>
        {#snippet overlay()}
          <AdaptivePopover
            isOpen={openMenu === 'model'}
            label={m.model_selector_title()}
            align="center"
            onClose={() => dismissMenu('model')}
            exclude={[triggerElement]}
            fitScrollArea
            popoverClass={POPOVER_CLASS}
            sheetActions={modelSettingsAction}
            sheetFixedContent={modelSearch}
            sheetInitialFocus="close"
            sheetScrollBasis={search.filteredBasis}
            bind:sheetScrollViewport={search.viewport}
            children={modelMenu}
          />
        {/snippet}
      </ComposerToolbarSlot>
      <ComposerToolbarSlot>
        {#if buttonReasoningLabel && hasReasoning}
          <button
            bind:this={reasoningTriggerElement}
            class="{TRIGGER_CLASS} {openMenu === 'reasoning' ? TRIGGER_OPEN_CLASS : ''}"
            onclick={() => toggleMenu('reasoning')}
            type="button"
            aria-label="{m.model_selector_reasoning()}：{buttonReasoningLabel}"
            aria-expanded={openMenu === 'reasoning'}
            title={buttonReasoningLabel}
          >
            <ReasoningEffortIcon
              effort={reasoningIconEffort}
              options={visibleReasoningOptions}
            />
            <span>{buttonReasoningLabel}</span>
          </button>
        {/if}
        {#snippet overlay()}
          {#if buttonReasoningLabel && hasReasoning}
            <AdaptivePopover
              isOpen={openMenu === 'reasoning'}
              label={m.model_selector_reasoning()}
              align="center"
              onClose={() => dismissMenu('reasoning')}
              exclude={[reasoningTriggerElement]}
              fitScrollArea
              popoverClass={POPOVER_CLASS}
              children={reasoningMenu}
            />
          {/if}
        {/snippet}
      </ComposerToolbarSlot>
    </div>
  {:else}
    <div class="relative">
      <button
        bind:this={triggerElement}
        class="{COMPACT_TRIGGER_CLASS} {openMenu === 'all' ? TRIGGER_OPEN_CLASS : ''}"
        onclick={() => toggleMenu('all')}
        type="button"
        disabled={isLoading}
        aria-busy={isLoading || isSwitching}
        aria-label={`${modelButtonLabel}${!readNotice && !credentialNotice && !switchLabel && buttonReasoningLabel
          ? `，${m.model_selector_reasoning()}：${buttonReasoningLabel}` : ''}`}
        aria-expanded={openMenu === 'all'}
        title={readNotice || credentialNotice || switchLabel || !buttonReasoningLabel
          ? modelButtonTooltip : `${buttonLabel} · ${buttonReasoningLabel}`}
      >
        {#if isLoading}
          <Skeleton class="h-[26px] w-[26px] shrink-0 rounded-full" />
        {:else}
          <span
            class="flex h-[26px] w-[26px] shrink-0 items-center justify-center"
            aria-hidden="true"
          >
            {#if readNotice}
              {@render attentionIcon(22)}
            {:else if switchLabel}
              {@render switchIcon(22)}
            {:else if credentialNotice}
              {@render attentionIcon(22)}
            {:else if hasReasoning}
              <ReasoningEffortIcon
                effort={reasoningIconEffort}
                options={visibleReasoningOptions}
                size={22}
              />
            {:else if currentModel}
              <ProviderIcon providerId={currentModel.providerId} size={22} />
            {:else}
              <ModelPickerIcon />
            {/if}
          </span>
        {/if}
      </button>
      <AdaptivePopover
        isOpen={openMenu === 'all'}
        label={m.model_selector_title()}
        onClose={closeMenu}
        exclude={[triggerElement]}
        popoverClass={POPOVER_CLASS}
        sheetScrollMemory={search.filtered ? undefined : sheetScrollMemory}
        sheetActions={modelSettingsAction}
        sheetFixedContent={modelSearch}
        sheetInitialFocus="close"
        sheetScrollBasis={search.filteredBasis}
        bind:sheetScrollViewport={search.viewport}
        children={allMenu}
      />
    </div>
  {/if}
{:else}
  <!-- 原生宿主没有可锚定的 Web 触发按钮，只能用抽屉。 -->
  <AdaptivePopover
    isOpen={openMenu !== null}
    label={m.model_selector_title()}
    presentation="sheet"
    onClose={closeMenu}
    sheetScrollMemory={search.filtered ? undefined : sheetScrollMemory}
    sheetActions={modelSettingsAction}
    sheetFixedContent={modelSearch}
    sheetInitialFocus="close"
    sheetScrollBasis={search.filteredBasis}
    bind:sheetScrollViewport={search.viewport}
    children={allMenu}
  />
{/if}

{#snippet attentionIcon(size: number)}
  <CircleAlert {size} class="shrink-0 {CHAT_ATTENTION_TEXT_CLASS}" aria-hidden="true" />
{/snippet}

{#snippet switchIcon(size: number)}
  {#if isSwitching}
    <Loader {size} class="shrink-0 motion-safe:animate-spin" aria-hidden="true" />
  {:else}
    <Clock {size} class="shrink-0" aria-hidden="true" />
  {/if}
{/snippet}

{#snippet modelSearch()}
  {#if search.visible}
    <div bind:this={search.header} class="px-[var(--menu-inset)] pt-1.5 pb-1">
      <SearchField type="search" size="list-row" bind:value={search.query} placeholder={m.model_selector_search()} />
    </div>
  {/if}
{/snippet}

{#snippet modelSettingsAction(closeThen: CloseThen)}
  <IconButton size="md" ariaLabel={m.chat_model_open_settings()} title={m.chat_model_open_settings()}
    onclick={() => closeThen(() => appView.selectSettingsPage('models'))}>
    <Settings size={16} />
  </IconButton>
{/snippet}

{#snippet modelList(scope: 'inline' | 'model', closeThen: CloseThen)}
  <div bind:this={search.content} class={scope === 'inline' ? 'pt-1.5' : ''}>
    <ModelSelectorMenu state={model.menu} {scope} {connectionNotice} {closeThen} query={search.query} />
  </div>
{/snippet}

{#snippet allMenu(_form: AdaptivePopoverForm, closeThen: CloseThen)}
  {@render modelList('inline', closeThen)}
{/snippet}

{#snippet modelMenu(form: AdaptivePopoverForm, closeThen: CloseThen)}
  {#if form === 'sheet'}
    {@render modelList('model', closeThen)}
  {:else}
    <div class="flex flex-col"
      style:--model-picker-filtered-basis={search.filteredBasis === undefined ? undefined : `${search.filteredBasis}px`}
      style:max-height={`min(${MODEL_POPOVER_MAX_HEIGHT}, var(--popover-available-height, ${MODEL_POPOVER_MAX_HEIGHT}))`}>
      <div class="flex shrink-0 items-center pr-[var(--menu-inset)]">
        <div class="min-w-0 flex-1">{@render modelSearch()}</div>
        {@render modelSettingsAction(closeThen)}
      </div>
      <PopoverScrollArea bind:viewport={search.viewport} maxHeight={MODEL_POPOVER_MAX_HEIGHT}
        class="min-h-0! basis-[var(--model-picker-filtered-basis,auto)] p-[var(--menu-inset)]">
        {@render modelList('model', closeThen)}
      </PopoverScrollArea>
    </div>
  {/if}
{/snippet}

{#snippet reasoningMenu(form: AdaptivePopoverForm, closeThen: CloseThen)}
  {#if form === 'sheet'}
    <ModelSelectorMenu state={model.menu} scope="reasoning" {connectionNotice} {closeThen} />
  {:else}
    <PopoverScrollArea class="p-[var(--menu-inset)]">
      <ModelSelectorMenu state={model.menu} scope="reasoning" {connectionNotice} {closeThen} />
    </PopoverScrollArea>
  {/if}
{/snippet}
