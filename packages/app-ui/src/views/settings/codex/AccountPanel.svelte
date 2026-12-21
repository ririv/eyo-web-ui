<script lang="ts">
  import { getContext, onMount } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { slide } from 'svelte/transition';
  import { AlertCircle, KeyRound, Loader, LogIn, LogOut, RefreshCw, Trash2 } from '@lucide/svelte';
  import { useMediaQuery } from '@ririv/shared-kit-svelte';
  import AuthorizationCard from './AuthorizationCard.svelte';
  import ApiKeyLoginForm from './ApiKeyLoginForm.svelte';
  import BuiltInModelList from './BuiltInModelList.svelte';
  import { safeErrorKind } from '@ririv/shared-kit';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import type {
    AccountCredits,
    AccountPlan,
    AccountUsage,
    RateLimitWindow,
  } from '@ririv/codex-api-adapter';
  import { chatGptLoginFor } from '$lib/appServer/api/chatGptLogin.svelte';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { APP_ACTION_CONTROL_MUTED_CLASS, APP_BLOCK_BUTTON_PRIMARY_CLASS, APP_BLOCK_BUTTON_SECONDARY_CLASS } from '$lib/styles/appControls';
  import { openAiCredentialsFor } from '$lib/settings/openAiCredentials.svelte';
  import { providerCatalogsFor } from '$lib/settings/providerModelCatalogs';
  import { BuildFeature, isFeatureEnabled } from '$lib/developmentFeatures';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const credentials = openAiCredentialsFor(bridge);
  const catalogs = providerCatalogsFor(bridge);
  const login = chatGptLoginFor(bridge);
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const panelMotion = $derived({ duration: reducedMotion.matches ? 0 : 160, easing: cubicOut });
  const chatGptLoginEnabled = isFeatureEnabled(BuildFeature.ChatGptLogin);
  const loginPending = $derived(chatGptLoginEnabled && login.flow.type !== 'idle');
  const credentialStatus = $derived(credentials.status);
  const chatGptAccount = $derived(credentialStatus.type === 'chatgpt' ? credentialStatus : null);
  let accountUsage = $state<AccountUsage | null>(null);
  let isRefreshing = $state(false);
  let isLogoutPending = $state(false);
  let errorMessage = $state('');
  const visibleError = $derived(errorMessage || (credentialStatus.type === 'failed'
    ? m.settings_codex_account_load_failed()
    : ''));
  let loginMethod = $state<'choose' | 'chatgpt' | 'apiKey'>('choose');
  let rateLimitRows = $derived(windowRows(accountUsage));
  let credits = $derived(creditsText(accountUsage?.credits));
  const panelState = $derived.by(() => {
    if (loginPending) return 'chatgptLogin';
    switch (credentialStatus.type) {
      case 'chatgpt': return 'account';
      case 'apiKey': return 'apiKeyActive';
      case 'required':
        if (chatGptLoginEnabled && loginMethod === 'chatgpt') return 'chatgptLogin';
        if (loginMethod === 'apiKey') return 'apiKeyLogin';
        return 'choose';
      case 'checking': return 'loading';
      case 'failed': return 'failed';
    }
  });
  const visiblePanels = $derived([panelState] as const);

  onMount(() => {
    void credentials.ensureLoaded();
  });

  $effect(() => {
    if (credentialStatus.type === 'chatgpt' || credentialStatus.type === 'apiKey') {
      loginMethod = 'choose';
    }
  });

  $effect(() => {
    accountUsage = null;
    if (!chatGptAccount) return;
    let cancelled = false;
    void bridge.accountUsageRead().then(
      (usage) => { if (!cancelled) accountUsage = usage; },
      (error) => console.error('读取 ChatGPT 限额失败', safeErrorKind(error)),
    );
    return () => { cancelled = true; };
  });

  async function refreshAccountInfo() {
    isRefreshing = true;
    errorMessage = '';
    try {
      // 上游入口负责令牌续期，界面状态只读取内置连接。
      if (chatGptAccount) await bridge.accountProfileRead(true);
      await credentials.refresh();
      if (credentials.status.type === 'chatgpt') await catalogs.refreshOpenAiAccount();
    } catch (error) {
      console.error('刷新 ChatGPT 账号失败', safeErrorKind(error));
      errorMessage = m.settings_codex_account_load_failed();
    } finally {
      isRefreshing = false;
    }
  }

  async function signInWithApiKey(key: string) {
    if (credentialStatus.type !== 'required' || loginPending) {
      throw new Error('当前已有生效或进行中的登录');
    }
    await bridge.accountLoginWithApiKey(key);
  }

  async function logoutAccount() {
    if (isLogoutPending) return;
    isLogoutPending = true;
    errorMessage = '';
    try {
      await bridge.accountLogout();
    } catch (error) {
      console.error('退出 Codex 登录失败', safeErrorKind(error));
      errorMessage = m.settings_codex_account_logout_failed();
      sharedMessageStore.error(m.settings_codex_account_logout_failed());
    } finally {
      isLogoutPending = false;
    }
  }

  function formatPlan(planType: AccountPlan) {
    switch (planType) {
      case 'free':
        return 'Free';
      case 'go':
        return 'Go';
      case 'plus':
        return 'Plus';
      case 'pro':
        return 'Pro';
      case 'prolite':
        return 'Pro Lite';
      case 'promax':
        return 'Pro Max';
      case 'team':
        return 'Team';
      case 'self_serve_business_prolite':
      case 'self_serve_business_usage_based':
      case 'business':
        return 'Business';
      case 'ent26':
      case 'enterprise_cbp_automation':
      case 'enterprise_cbp_usage_based':
      case 'enterprise':
        return 'Enterprise';
      case 'edu':
      case 'edu_plus':
      case 'edu_pro':
        return 'Edu';
      case 'sci':
        return 'Sci';
      case 'sci_plus':
        return 'Sci Plus';
      case 'unknown':
        return 'Unknown';
    }
  }

  function windowRows(usage: AccountUsage | null) {
    if (!usage) return [];
    const rows: { label: string; window: RateLimitWindow }[] = [];
    if (usage.primary)
      rows.push({ label: m.settings_codex_rate_limit_primary(), window: usage.primary });
    if (usage.secondary)
      rows.push({ label: m.settings_codex_rate_limit_secondary(), window: usage.secondary });
    return rows;
  }

  function percentRemaining(window: RateLimitWindow) {
    return Math.max(0, Math.min(100, 100 - window.usedPercent));
  }

  function resetText(resetsAt: number | null) {
    if (!resetsAt) return '';
    return m.settings_codex_rate_limit_resets_at({
      time: new Date(resetsAt * 1000).toLocaleString(),
    });
  }

  function creditsText(credits: AccountCredits | null | undefined) {
    if (!credits?.hasCredits) return '';
    if (credits.unlimited) return m.settings_codex_rate_limit_credits_unlimited();
    const balance = formatCreditBalance(credits.balance);
    if (!balance) return '';
    return m.settings_codex_rate_limit_credits_balance({ balance });
  }

  function formatCreditBalance(raw: string | null) {
    const trimmed = raw?.trim();
    if (!trimmed) return '';
    const value = Number(trimmed);
    if (!Number.isFinite(value) || value <= 0) return '';
    return String(Math.round(value));
  }
</script>

<!-- 登录前后保持同一内容分组，只切换分组内部状态。 -->
<SettingsGroup
  title={m.settings_codex_account_login_method()}
  badge={credentialStatus.type === 'chatgpt'
    ? m.settings_codex_account_authorized()
    : credentialStatus.type === 'apiKey'
      ? m.settings_codex_account_api_key()
      : credentialStatus.type === 'required' && !loginPending
        ? m.chat_model_unauthenticated()
        : undefined}
>
  {#snippet action()}
    <button
      class={APP_ACTION_CONTROL_MUTED_CLASS}
      type="button"
      onclick={refreshAccountInfo}
      disabled={credentialStatus.type === 'checking' || isRefreshing}
    >
      {#if isRefreshing}
        <Loader size={16} class="animate-spin" />
      {:else}
        <RefreshCw size={16} />
      {/if}
      {m.settings_codex_account_refresh()}
    </button>
  {/snippet}

  {#each visiblePanels as state (state)}
    <div class="flow-root min-w-0" transition:slide={panelMotion}>
      {@render panelContent(state)}
    </div>
  {/each}
  {#if visibleError}
    <div role="alert" class="flex items-center gap-2 px-3 py-2.5 text-sm text-danger" transition:slide={panelMotion}>
      <AlertCircle size={16} class="shrink-0" />
      {visibleError}
    </div>
  {/if}
</SettingsGroup>

{#snippet panelContent(state: typeof panelState)}
  {#if state === 'loading'}
    <div class="flex items-center gap-3 px-3 py-3 text-sm text-text-muted">
      <Loader size={18} class="animate-spin" />
      {m.chat_loading()}
    </div>
  {:else if state === 'choose'}
    <div class="space-y-2.5 p-3">
      {#if chatGptLoginEnabled}
        <button type="button" class={APP_BLOCK_BUTTON_PRIMARY_CLASS} onclick={() => (loginMethod = 'chatgpt')}>
          <LogIn size={16} />{m.settings_codex_account_use_chatgpt()}
        </button>
      {/if}
      <button type="button" class={chatGptLoginEnabled ? APP_BLOCK_BUTTON_SECONDARY_CLASS : APP_BLOCK_BUTTON_PRIMARY_CLASS} onclick={() => (loginMethod = 'apiKey')}>
        <KeyRound size={16} />{m.settings_codex_account_use_api_key()}
      </button>
    </div>
  {:else if state === 'chatgptLogin'}
    <AuthorizationCard />
    {#if !loginPending}
      <div class="px-3 pb-3">
        <button type="button" class={APP_BLOCK_BUTTON_SECONDARY_CLASS} onclick={() => (loginMethod = 'choose')}>
          {m.settings_cancel()}
        </button>
      </div>
    {/if}
  {:else if state === 'apiKeyLogin'}
    <ApiKeyLoginForm onSave={signInWithApiKey} onCancel={() => (loginMethod = 'choose')} errorMotion={panelMotion} />
  {:else if state === 'apiKeyActive'}
    <SettingsRow title={m.settings_codex_account_api_key()} description={m.settings_codex_account_api_key_desc()}>
      {#snippet trailing()}{@render logoutButton('removeApiKey')}{/snippet}
    </SettingsRow>
  {:else if state === 'account' && chatGptAccount}
    <SettingsRow title={chatGptAccount.email ?? m.settings_codex_account_authorized()} badge={formatPlan(chatGptAccount.planType)}>
      {#snippet trailing()}
        {@render logoutButton('signOut')}
      {/snippet}
    </SettingsRow>

    {#if rateLimitRows.length > 0 || credits}
      <div class="space-y-2.5 px-3 py-3">
        <div class="text-xs font-medium text-text-secondary">
          {m.settings_codex_rate_limit_title()}
        </div>

        {#each rateLimitRows as row (row.label)}
          {@const remaining = percentRemaining(row.window)}
          <div class="space-y-1">
            <div class="flex items-center justify-between gap-3 text-xs text-text-muted">
              <span>{row.label}</span>
              <span
                >{m.settings_codex_rate_limit_remaining({ percent: Math.round(remaining) })}</span
              >
            </div>
            <!-- 用量条是数据展示不是强调，用中性色，主题色留给真正需要点缀的地方。 -->
            <div class="h-1.5 overflow-hidden rounded-full bg-surface-active">
              <div
                class="h-full rounded-full bg-text-secondary"
                style={`width: ${remaining}%`}
              ></div>
            </div>
            {#if resetText(row.window.resetsAt)}
              <div class="text-[11px] text-text-muted">{resetText(row.window.resetsAt)}</div>
            {/if}
          </div>
        {/each}

        {#if credits}
          <div class="text-xs text-text-muted">{credits}</div>
        {/if}
      </div>
    {/if}
  {/if}
{/snippet}

{#if credentialStatus.type !== 'checking' && credentialStatus.type !== 'failed' && !loginPending}
  <div class="pt-4">
    <BuiltInModelList credential={credentialStatus.type} />
  </div>
{/if}

{#snippet logoutButton(action: 'removeApiKey' | 'signOut')}
  <button
    class="-my-1 shrink-0 text-[13px] {APP_ACTION_CONTROL_MUTED_CLASS}"
    type="button"
    aria-label={action === 'removeApiKey' ? m.settings_codex_account_remove_api_key() : undefined}
    onclick={logoutAccount}
    disabled={isLogoutPending}
  >
    {#if isLogoutPending}
      <Loader size={14} class="animate-spin motion-reduce:animate-none" aria-hidden="true" />
    {:else if action === 'removeApiKey'}
      <Trash2 size={14} aria-hidden="true" />
    {:else}
      <LogOut size={14} aria-hidden="true" />
    {/if}
    {action === 'removeApiKey' ? m.common_remove() : m.settings_codex_account_sign_out()}
  </button>
{/snippet}
