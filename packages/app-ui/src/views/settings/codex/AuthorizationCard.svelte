<script lang="ts">
  import { writeClipboardText, safeErrorKind } from '@ririv/shared-kit';
  import { getContext } from 'svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { chatGptLoginFor, DeviceCodeRequestTimeout } from '$lib/appServer/api/chatGptLogin.svelte';
  import { KeyRound, LogIn, ExternalLink, Loader, X } from '@lucide/svelte';
  import {
    APP_BLOCK_BUTTON_PRIMARY_CLASS,
    APP_BLOCK_BUTTON_SECONDARY_CLASS,
    APP_BLOCK_PANEL_CLASS,
  } from '$lib/styles/appControls';
  import { CopyButton } from '@ririv/agent-ui';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import * as m from '$lib/paraglide/messages.js';

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const login = chatGptLoginFor(bridge);
  const flow = $derived(login.flow);

  let startingLogin = $state<'browser' | 'deviceCode' | null>(null);
  let isCancelPending = $state(false);
  let copiedDeviceCode = $state(false);

  async function handleBrowserLogin() {
    startingLogin = 'browser';
    try {
      const response = await bridge.accountLogin('chatgpt');
      if (response.type !== 'chatgpt') throw new Error('无效的浏览器登录响应');
      if (login.flow.type === 'browser' && login.flow.loginId === response.loginId) {
        await bridge.openAuthorizationUrl(response.authUrl, response.loginId);
      }
    } catch (e) {
      console.error('浏览器登录失败', safeErrorKind(e));
      sharedMessageStore.error(m.settings_codex_account_authorize_failed());
    } finally {
      startingLogin = null;
    }
  }

  async function handleDeviceLogin() {
    startingLogin = 'deviceCode';
    try {
      const response = await bridge.accountLogin('chatgptDeviceCode');
      if (response.type !== 'chatgptDeviceCode') throw new Error('无效的设备码登录响应');
    } catch (e) {
      console.error('设备码登录失败', safeErrorKind(e));
      sharedMessageStore.error(e instanceof DeviceCodeRequestTimeout
        ? m.login_device_code_timeout()
        : m.login_device_code_request_failed());
    } finally {
      startingLogin = null;
    }
  }

  async function handleCancelLogin() {
    if (flow.type === 'idle' || isCancelPending) return;
    const { loginId } = flow;
    isCancelPending = true;
    try {
      await bridge.accountLoginCancel(loginId);
    } catch (e) {
      console.error('取消登录失败', safeErrorKind(e));
      sharedMessageStore.error(m.settings_codex_account_cancel_failed());
    } finally {
      isCancelPending = false;
    }
  }

  async function copyDeviceCode(code: string) {
    try {
      await writeClipboardText(code);
      copiedDeviceCode = true;
      window.setTimeout(() => (copiedDeviceCode = false), 2000);
    } catch (error) {
      console.error('复制设备代码失败', safeErrorKind(error));
    }
  }

  async function openVerificationUrl(url: string, loginId: string) {
    try {
      await bridge.openAuthorizationUrl(url, loginId);
    } catch (e) {
      console.error('打开验证页面失败', safeErrorKind(e));
      sharedMessageStore.error(m.settings_codex_account_authorize_failed());
    }
  }
</script>

<!--
  授权只是账号分组的一种状态，所以这里只输出内容，
  登录前后始终沿用同一组内容层级，不额外形成外层卡片。
-->
<div class="space-y-4 p-3">
  <div class="flex items-center gap-3">
    <div class="rounded-control bg-surface-active p-2">
      <KeyRound size={18} class="text-text-secondary" />
    </div>
    <div class="min-w-0">
      <h2 class="text-base font-semibold text-text-primary">
        {m.login_welcome()}
      </h2>
      <p class="mt-1 text-sm leading-5 text-text-muted">
        {m.login_signin_desc()}
      </p>
    </div>
  </div>

  {#if flow.type === 'idle' && startingLogin === null}
    <div class="space-y-2.5">
      <button class={APP_BLOCK_BUTTON_PRIMARY_CLASS} onclick={handleBrowserLogin}>
        <LogIn size={16} />
        {m.login_signin_btn()}
      </button>
      <button class={APP_BLOCK_BUTTON_SECONDARY_CLASS} onclick={handleDeviceLogin}>
        {m.login_device_code_btn()}
      </button>
    </div>
  {:else if flow.type === 'deviceCode'}
    {@const deviceCode = flow}
    <div class="space-y-4">
      <p class="text-sm text-text-muted">{m.login_device_code_instructions()}</p>
      <button
        type="button"
        class="relative w-full p-3 text-center transition-colors duration-[var(--motion-fast)] hover:bg-surface-active {APP_BLOCK_PANEL_CLASS}"
        onclick={() => copyDeviceCode(deviceCode.userCode)}
      >
        <div class="mb-2 text-[11px] font-medium tracking-wider text-text-muted uppercase">
          {copiedDeviceCode ? m.login_device_code_copied() : m.login_device_code()}
        </div>
        <div class="relative flex items-center justify-center">
          <div class="font-mono text-2xl font-bold tracking-widest text-text-primary select-all">
            {deviceCode.userCode}
          </div>
        </div>
      </button>

      <div class="flex items-center justify-center gap-2 text-sm">
        <Loader size={14} class="animate-spin text-text-muted" />
        <button
          type="button"
          onclick={() => openVerificationUrl(deviceCode.verificationUrl, deviceCode.loginId)}
          class="inline-flex items-center gap-2 font-medium text-accent transition-colors hover:text-accent-hover"
        >
          {m.login_open_verification()}
          <ExternalLink size={14} />
        </button>
        <CopyButton
          content={deviceCode.verificationUrl}
          title={m.login_copy_verification_url()}
        />
      </div>

      <button
        class={APP_BLOCK_BUTTON_SECONDARY_CLASS}
        onclick={handleCancelLogin}
        disabled={isCancelPending}
      >
        {#if isCancelPending}
          <Loader size={16} class="animate-spin" />
        {:else}
          <X size={16} />
        {/if}
        {m.login_cancel()}
      </button>
    </div>
  {:else if flow.type === 'browser'}
    {@const browser = flow}
    <div class="space-y-2.5">
      <div
        class="flex w-full items-center justify-center gap-2 rounded-control bg-surface-hover px-3 py-2.5 text-sm font-medium text-text-secondary"
      >
        <Loader size={16} class="animate-spin" />
        {m.login_browser_pending()}
      </div>

      <button class={APP_BLOCK_BUTTON_SECONDARY_CLASS} onclick={() => openVerificationUrl(browser.authUrl, browser.loginId)}>
        <ExternalLink size={16} />
        {m.login_reopen_browser()}
      </button>

      <button
        class={APP_BLOCK_BUTTON_SECONDARY_CLASS}
        onclick={handleCancelLogin}
        disabled={isCancelPending}
      >
        {#if isCancelPending}
          <Loader size={16} class="animate-spin" />
        {:else}
          <X size={16} />
        {/if}
        {m.login_cancel()}
      </button>
    </div>
  {:else}
    <div class="flex flex-col items-center justify-center gap-3 px-3 py-4 {APP_BLOCK_PANEL_CLASS}">
      <Loader size={22} class="animate-spin text-text-muted" />
      <span role="status" class="text-sm text-text-muted">
        {startingLogin === 'deviceCode' ? m.login_device_code_requesting() : m.login_starting()}
      </span>
    </div>
  {/if}
</div>
