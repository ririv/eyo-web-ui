<script lang="ts">
  import { MessageContainer } from "@ririv/shared-kit-svelte";
  import { sharedMessageStore } from "$lib/stores/sharedMessageStore.svelte";
  import * as m from "$lib/paraglide/messages.js";
  import { isMock } from "$lib/bridge/mockMode";
  import WelcomeScreen from "$lib/components/startup/WelcomeScreen.svelte";
  import { mockStartupPreview } from "$lib/components/debug/mockStartupPreview.svelte";
  import ThemeRecoveryView from "$lib/components/system/ThemeRecoveryView.svelte";
  import type { AppRuntime } from './appRuntime.svelte';
  import type { AppStartup } from './appStartup.svelte';
  import type { Snippet } from 'svelte';

  let { runtime, startup, children }: { runtime: AppRuntime; startup: AppStartup; children: Snippet } = $props();
  const coreStartup = $derived(runtime.coreStartup);
</script>

{#if coreStartup.type === 'themeRecovery'}
  <ThemeRecoveryView
    error={coreStartup.error}
    onReset={runtime.themeStartup.resetAppearance}
  />
{:else if coreStartup.type === 'failed'}
  <div
    class="relative z-10 flex flex-1 flex-col items-center justify-center gap-2 bg-[#f7f7f8] px-6 text-center text-[#1f2937]"
  >
    <p class="text-sm font-medium text-[#b42318]">{m.app_core_startup_failed()}</p>
    <p class="max-w-xl text-xs text-[#596273]">{coreStartup.error.message}</p>
  </div>
{:else if startup.welcomeStep !== null}
  <WelcomeScreen
    step={startup.welcomeStep}
    supportsPhoneStep={startup.supportsWelcomePhone}
    providerId={startup.welcomeProviderId}
    onChooseProvider={startup.chooseWelcomeProvider}
    onModelDone={startup.continueAfterWelcomeModel}
    phoneMethodsExpanded={isMock ? mockStartupPreview.welcomeRoute === 'phone-methods' : startup.welcomePhoneMethodsExpanded}
    onPhoneMethodsExpandedChange={startup.setWelcomePhoneMethodsExpanded}
    onBack={startup.backInWelcome}
    onFinish={startup.finishWelcome}
  />
  <MessageContainer store={sharedMessageStore} />
{:else if startup.applicationReady && coreStartup.type !== 'loading'}
  {@render children()}
{/if}
