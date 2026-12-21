<script lang="ts">
  import { ChevronLeft } from '@lucide/svelte';
  import { OverlayScrollbar } from '@ririv/agent-ui';
  import { TextSwap, useMediaQuery } from '@ririv/shared-kit-svelte';
  import { untrack } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { fade } from 'svelte/transition';
  import appIcon from '../../../assets/app-icon.png';
  import { motionDurationMs } from '$lib/navigation/viewTransition';
  import PageStack from '$lib/navigation/PageStack.svelte';
  import { SPLIT_LAYOUT_MEDIA_QUERY } from '$lib/viewport/layoutMode';
  import * as m from '$lib/paraglide/messages.js';
  import type { WelcomeStep } from '$lib/startup/welcome';
  import PhoneControlSettings from '../../../views/settings/phoneControl/PhoneControlSettings.svelte';
  import ModelsPage from '../../../views/settings/pages/ModelsPage.svelte';
  import { findModelConnection } from '../../../views/settings/models/modelConnections';

  let {
    step,
    supportsPhoneStep,
    providerId,
    onChooseProvider,
    onModelDone,
    phoneMethodsExpanded,
    onPhoneMethodsExpandedChange,
    onBack,
    onFinish,
  }: {
    step: WelcomeStep;
    supportsPhoneStep: boolean;
    providerId: string | null;
    onChooseProvider: (providerId: string) => void;
    onModelDone: () => void;
    phoneMethodsExpanded: boolean;
    onPhoneMethodsExpandedChange: (expanded: boolean) => void;
    onBack: () => void;
    onFinish: () => void;
  } = $props();
  const titleIdPrefix = $props.id();
  // 两个主步骤复用一页，让步骤指示器连续；从供应商详情进入手机步骤仍是前进。
  const currentPage = $derived(
    step === 'model' && providerId !== null
      ? { key: `provider-${providerId}`, depth: 1, step, providerId }
      : { key: 'main', depth: step === 'phone' ? 2 : 0, step, providerId: null },
  );
  const stepDuration = 350;
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const splitLayout = useMediaQuery(SPLIT_LAYOUT_MEDIA_QUERY);
  let connectionsExpanded = $state(false);
  let phoneProgressPlacement = $state<'center' | 'corner'>(untrack(() =>
    step === 'phone' && phoneMethodsExpanded ? 'corner' : 'center',
  ));
  let previous = untrack(() => currentPage);
  let mainStepChanged = $state(false);
  const stepFade = $derived({
    duration: mainStepChanged && !reducedMotion.matches ? motionDurationMs('--motion-normal') : 0,
    easing: cubicOut,
  });
  let scrollSection = $state<HTMLElement>();
  let scrollContent = $state<HTMLDivElement>();
  let title = $state<HTMLHeadingElement>();
  $effect.pre(() => {
    const next = currentPage;
    mainStepChanged = previous.key === next.key && previous.step !== next.step;
    previous = next;
  });
  $effect(() => {
    // 两步共用滚动容器，切一步仍从新正文的开头进入。
    void step;
    if (scrollSection?.scrollTop) scrollSection.scrollTop = 0;
    title?.focus({ preventScroll: true });
  });

  function continueFromModel() {
    // 前进时仅继承进度位置；手机列表仍按自己的默认状态启动。
    phoneProgressPlacement = connectionsExpanded ? 'corner' : 'center';
    onModelDone();
  }

  function changePhoneMethodsExpanded(expanded: boolean) {
    phoneProgressPlacement = expanded ? 'corner' : 'center';
    onPhoneMethodsExpandedChange(expanded);
  }

  function moveStepIndicator(_node: Element, { from, to }: { from: DOMRect; to: DOMRect }) {
    const x = from.x + from.width / 2 - (to.x + to.width / 2);
    const y = from.y + from.height / 2 - (to.y + to.height / 2);
    return {
      duration: reducedMotion.matches ? 0 : motionDurationMs('--motion-slow'),
      easing: cubicOut,
      css: (_t: number, u: number) => `transform: translate(${x * u}px, ${y * u}px)`,
    };
  }
</script>

<!-- 主步骤按内容自然居中，仅步骤指示器过渡；供应商详情保留层级转场。 -->
<PageStack page={currentPage} layout={splitLayout.matches ? 'split' : 'stacked'} class="bg-bg-primary w-full">
  {#snippet children(page)}
    {@const modelIntro = page.step === 'model' && page.providerId === null}
    {@const dockHeader = page.step === 'phone' ? phoneProgressPlacement === 'corner' : modelIntro && connectionsExpanded}
    {@const stepPlacement = {
      docked: dockHeader,
      compact: supportsPhoneStep && !dockHeader && (modelIntro || page.step === 'phone'),
    }}
    {@const showBrand = modelIntro && !dockHeader}
    {@const titleId = `${titleIdPrefix}-${page.key}`}
    {@const stepLabelId = `${titleId}-step`}
    {@const scrollId = `${titleId}-scroll`}
    <div class="welcome-page relative flex min-h-0 w-full flex-1">
      <section
        id={scrollId}
        class="welcome-screen overlay-scrollbar-target flex min-h-0 w-full flex-1 flex-col overflow-y-auto text-text-primary"
        bind:this={scrollSection}
        aria-labelledby={titleId}
      >
        <div
          bind:this={scrollContent}
          class={[
            'welcome-main-content mx-auto flex w-full flex-col',
            modelIntro || page.step === 'phone' ? 'my-auto max-w-sm flex-none' : 'max-w-lg flex-1',
          ]}
        >
          {#if page.providerId !== null}
            <button
              class="mb-5 flex min-h-11 w-fit items-center gap-1 text-sm text-text-secondary hover:text-text-primary"
              type="button"
              onclick={onBack}
            >
              <ChevronLeft size={18} aria-hidden="true" />{m.common_back()}
            </button>
          {/if}
          <div class="welcome-progress-heading selectable-content mx-auto w-full space-y-3 text-center">
            {#if modelIntro || page.step === 'phone'}
              <!-- 两步共用欢迎语节点，展开和换步都走同一淡变。 -->
              <div class="welcome-brand-slot" class:concealed={!showBrand} aria-hidden={!showBrand || undefined}>
                <p class="welcome-brand flex min-h-0 items-center justify-center gap-1.5 overflow-hidden text-sm font-medium text-text-secondary">
                  <!-- 复用 Android 启动图标的透明前景，视口去掉为系统裁切预留的空白。 -->
                  <svg class="size-[18px] shrink-0 dark:invert" viewBox="103 140 197 240" aria-hidden="true">
                    <image href={appIcon} width="432" height="432" />
                  </svg>
                  <span>{m.welcome_title()}</span>
                </p>
              </div>
            {/if}
            {#each [stepPlacement] as placement ('step')}
              <div
                class="welcome-step-indicator mx-auto grid w-fit max-w-full justify-items-center gap-2"
                class:docked={placement.docked}
                class:compact={placement.compact}
                animate:moveStepIndicator
              >
                <p id={stepLabelId} class="text-xs text-text-muted">
                  <TextSwap
                    text={page.step === 'model' ? m.welcome_step_models() : m.welcome_step_phone()}
                    swapKey={page.step}
                    duration={stepDuration}
                    textClass={placement.docked ? 'justify-self-end' : 'justify-self-center'}
                  />
                </p>
                {#if supportsPhoneStep}
                  <div
                    class="relative flex gap-1"
                    role="progressbar"
                    aria-labelledby={stepLabelId}
                    aria-valuemin={0}
                    aria-valuemax={2}
                    aria-valuenow={page.step === 'model' ? 1 : 2}
                    style:--welcome-step-duration={`${stepDuration}ms`}
                  >
                    <span class={['h-1 w-5 rounded-full', page.step === 'phone' ? 'bg-accent/45' : 'bg-text-muted/30']}></span>
                    <span class="bg-text-muted/30 h-1 w-5 rounded-full"></span>
                    <span
                      class="welcome-step-highlight bg-accent absolute inset-y-0 left-0 w-5 rounded-full"
                      class:second={page.step === 'phone'}
                    ></span>
                  </div>
                {/if}
              </div>
            {/each}
          </div>
          {#key page.step}
            <div class="welcome-step-body flex flex-col gap-6" class:pt-3={!dockHeader} in:fade={stepFade}>
              <div class="selectable-content mx-auto space-y-3 text-center">
                <h1
                  bind:this={title}
                  id={titleId}
                  tabindex="-1"
                  class="text-3xl leading-tight font-semibold tracking-tight outline-none"
                >
                  {page.step === 'model'
                    ? page.providerId === null
                      ? m.welcome_configure_model()
                      : findModelConnection(page.providerId).title()
                    : m.welcome_phone_offer_title()}
                </h1>
                {#if page.providerId === null}
                  <p class="text-base leading-relaxed text-text-secondary">
                    {page.step === 'model'
                      ? m.welcome_model_description()
                      : m.welcome_phone_offer_description()}
                  </p>
                {/if}
              </div>
              {#if page.step === 'model'}
                <ModelsPage
                  presentation={{
                    type: 'setup',
                    onOpen: onChooseProvider,
                    onContinue: continueFromModel,
                    ...(page.providerId === null
                      ? {
                          providerId: page.providerId,
                          connectionsExpanded,
                          onToggleConnections: () => (connectionsExpanded = !connectionsExpanded),
                        }
                      : { providerId: page.providerId }),
                  }}
                />
              {:else}
                <div class="flex shrink-0 flex-col gap-2">
                  <PhoneControlSettings presentation={{
                    type: 'setup',
                    onFinish,
                    methodsExpanded: phoneMethodsExpanded,
                    onMethodsExpandedChange: changePhoneMethodsExpanded,
                  }} />
                  <button
                    class="min-h-11 text-sm text-text-secondary hover:text-text-primary"
                    type="button"
                    onclick={onBack}>{m.common_back()}</button
                  >
                </div>
              {/if}
            </div>
          {/key}
        </div>
      </section>
      <OverlayScrollbar
        container={scrollSection}
        content={scrollContent}
        controls={scrollId}
        label={m.scrollbar_settings_detail()}
      />
    </div>
  {/snippet}
</PageStack>

<style>
  .welcome-page {
    --welcome-top-inset: max(1.5rem, env(safe-area-inset-top));
    --welcome-left-inset: max(1.5rem, env(safe-area-inset-left));
    --welcome-right-inset: max(1.5rem, env(safe-area-inset-right));
  }

  .welcome-screen {
    padding-block: var(--welcome-top-inset) max(1.5rem, env(safe-area-inset-bottom));
    padding-inline: var(--welcome-left-inset) var(--welcome-right-inset);
  }

  /* 收起态共用一行进度位置；展开态仍由内容自然居中。 */
  .welcome-main-content:has(.welcome-step-indicator.compact) {
    --welcome-brand-row: 2rem;
    --welcome-progress-y: clamp(4rem, 34svh, 18rem);
    margin-block: max(0px, calc(var(--welcome-progress-y) - var(--welcome-top-inset) - var(--welcome-brand-row))) auto;
  }

  .welcome-progress-heading:has(.welcome-step-indicator.compact) {
    position: relative;
    padding-block-start: var(--welcome-brand-row);
  }

  .welcome-progress-heading:has(.welcome-step-indicator.compact) > .welcome-brand-slot {
    position: absolute;
    inset-block-start: 0;
    inset-inline: 0;
    margin-block-end: 0;
  }

  /* 展开时步骤提示脱离滚动内容，顶端留出间距，避免与正文叠在一起。 */
  .welcome-screen:has(.welcome-step-indicator.docked) {
    padding-block-start: calc(var(--welcome-top-inset) + 2.5rem);
  }

  .welcome-step-indicator.docked {
    position: absolute;
    z-index: 1;
    inset-block-start: var(--welcome-top-inset);
    inset-inline-end: var(--welcome-right-inset);
    justify-items: end;
  }

  .welcome-brand-slot {
    display: grid;
    grid-template-rows: 1fr;
  }

  .welcome-brand-slot.concealed {
    grid-template-rows: 0fr;
    margin-block-end: 0;
    pointer-events: none;
  }

  .welcome-brand-slot.concealed .welcome-brand {
    opacity: 0;
  }

  .welcome-step-highlight.second {
    transform: translateX(calc(100% + var(--spacing)));
  }

  @media (prefers-reduced-motion: no-preference) {
    .welcome-brand-slot {
      transition: grid-template-rows var(--motion-normal) ease, margin-block-end var(--motion-normal) ease;
    }

    .welcome-brand {
      transition: opacity var(--motion-fast) ease;
    }

    .welcome-step-highlight {
      transition: transform var(--welcome-step-duration) cubic-bezier(0.65, 0, 0.35, 1);
    }
  }
</style>
