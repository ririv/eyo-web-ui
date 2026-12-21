<script lang="ts">
  import { systemTextInput } from '$lib/actions/systemTextInput';
  import { untrack } from 'svelte';
  import { Plug, CircleAlert } from '@lucide/svelte';
  import {
    REQUEST_SINGLE_LINE_FIELD_CLASS,
    REQUEST_HINT_CLASS,
    REQUEST_LABEL_CLASS,
    RequestCard,
    RequestCardButton,
  } from '@ririv/agent-ui';
  import type {
    SshExecutionApprovalDecision,
    SshExecutionApprovalRequest,
  } from '$lib/executionProviders/sshExecutionApproval';
  import { sshConnectionProfileLabel } from '$lib/executionProviders/sshConnectionProfile';
  import * as m from '$lib/paraglide/messages.js';

  /** 调用方按 requestId 重建组件，凭据输入不会带到下一次请求。 */
  let {
    request,
    remainingRequests = 0,
    viewportHeight,
    onDecide,
  }: {
    request: SshExecutionApprovalRequest;
    remainingRequests?: number;
    viewportHeight: number;
    onDecide: (decision: SshExecutionApprovalDecision) => void;
  } = $props();

  const secretId = $props.id();
  const usernameId = `${secretId}-username`;
  // 请求按 requestId 重建；只预填一次，不能用响应式回填覆盖用户正在编辑的用户名。
  let username = $state(untrack(() => request.profile.username ?? ''));
  let password = $state('');
  let rememberPassword = $state(false);
  let passphrase = $state('');

  let hostKeyChanged = $derived(request.verification.type === 'hostKeyChanged');
  let canUseSavedPassword = $derived(
    request.passwordStatus.type === 'saved' && username.trim() === request.profile.username,
  );
  let canConfirm = $derived(
    !hostKeyChanged &&
      username.trim().length > 0 &&
      (request.profile.authentication.type !== 'password' || password.length > 0 || canUseSavedPassword),
  );

  function confirm() {
    if (!canConfirm) return;
    if (request.profile.authentication.type === 'password') {
      onDecide({
        type: 'connect',
        username: username.trim(),
        authentication: password
          ? { type: 'password', password, ...(rememberPassword ? { remember: true } : {}) }
          : { type: 'savedPassword' },
      });
      return;
    }
    onDecide({
      type: 'connect',
      username: username.trim(),
      authentication: {
        type: 'privateKeyFile',
        path: request.profile.authentication.path,
        passphrase: passphrase || undefined,
      },
    });
  }
</script>

<RequestCard
  title={m.ssh_execution_approval_connect_title()}
  icon={hostKeyChanged ? CircleAlert : Plug}
  iconClass={hostKeyChanged ? 'text-danger' : 'rotate-45 text-text-secondary'}
  {remainingRequests}
  {viewportHeight}
>
  <div class="flex flex-col gap-3">
    <div class={REQUEST_HINT_CLASS}>{sshConnectionProfileLabel(request.profile)}</div>
    <dl
      class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 rounded-xl bg-surface-inset px-3 py-2.5 text-[13px]"
    >
      <dt class="text-text-secondary">{m.ssh_execution_approval_target()}</dt>
      <dd class="truncate font-mono text-text-primary">
        {request.profile.host}:{request.profile.port}
      </dd>
      <dt class="text-text-secondary">{m.execution_provider_mode_label()}</dt>
      <dd class="text-text-primary">
        {request.profile.mode.type === 'direct'
          ? m.execution_provider_mode_direct()
          : m.execution_provider_mode_codex()}
      </dd>
      {#if request.verification.type === 'ready'}
        <dt class="text-text-secondary">{m.execution_provider_host_verification_title()}</dt>
        <dd class="font-mono text-[12px] break-all text-text-primary">
          {request.verification.verification.type === 'sha256Fingerprint'
            ? request.verification.verification.fingerprint
            : request.verification.verification.path}
        </dd>
      {:else}
        <dt class="text-text-secondary">{m.execution_provider_fingerprint()}</dt>
        <dd class="font-mono text-[12px] break-all text-text-primary">
          {request.verification.observed.sha256Fingerprint}
        </dd>
      {/if}
    </dl>

    {#if request.verification.type === 'hostKeyChanged'}
      <div
        class="rounded-xl bg-danger/10 px-3 py-2.5 text-[13px] text-danger"
        role="alert"
      >
        <p class="font-medium">{m.execution_provider_host_changed_title()}</p>
        <p class="mt-1">{m.execution_provider_host_changed_description()}</p>
        <p class="mt-1">{m.ssh_execution_approval_host_changed_resolution()}</p>
        <p class="mt-2">
          {m.execution_provider_saved_fingerprint()}:
          <span class="font-mono text-[12px] break-all"
            >{request.verification.trusted.sha256Fingerprint}</span
          >
        </p>
      </div>
    {:else}
      {#if request.verification.type === 'confirmFirstUse'}
        <p
          class="rounded-xl bg-warning/10 px-3 py-2.5 text-[13px] text-warning"
        >
          {m.execution_provider_confirm_host_description({
            host: request.profile.host,
            port: String(request.profile.port),
          })}
        </p>
      {/if}

      <div class="flex flex-col gap-1.5">
        <label class={REQUEST_LABEL_CLASS} for={usernameId}
          >{m.execution_provider_username()}</label
        >
        <input
          use:systemTextInput
          id={usernameId}
          class={REQUEST_SINGLE_LINE_FIELD_CLASS}
          type="text"
          autocomplete="username"
          autocapitalize="none"
          spellcheck={false}
          bind:value={username}
        />
      </div>
      <div class="flex flex-col gap-1.5">
        <label class={REQUEST_LABEL_CLASS} for={secretId}>
          {request.profile.authentication.type === 'password'
            ? m.execution_provider_password()
            : m.execution_provider_key_passphrase()}
        </label>
        {#if request.profile.authentication.type === 'privateKeyFile'}
          <p class="truncate font-mono text-[12px] text-text-secondary">
            {request.profile.authentication.path}
          </p>
        {/if}
        <input
          use:systemTextInput
          id={secretId}
          class={REQUEST_SINGLE_LINE_FIELD_CLASS}
          type="password"
          autocomplete="off"
          placeholder={canUseSavedPassword ? m.execution_provider_password_saved_hint() : undefined}
          value={request.profile.authentication.type === 'password' ? password : passphrase}
          oninput={(event) => {
            const value = event.currentTarget.value;
            if (request.profile.authentication.type === 'password') password = value;
            else passphrase = value;
          }}
        />
        {#if request.profile.authentication.type === 'password' && (request.passwordStatus.type === 'notSaved' || (request.passwordStatus.type === 'saved' && password.length > 0))}
          <label class="flex min-h-9 items-center gap-2 text-sm text-text-secondary">
            <input type="checkbox" class="size-4 accent-accent" bind:checked={rememberPassword} />
            {m.execution_provider_remember_password()}
          </label>
        {:else if request.passwordStatus.type === 'unavailable'}
          <p role="status" class="text-xs text-text-secondary">{request.passwordStatus.message}</p>
        {/if}
      </div>
    {/if}
  </div>

  {#snippet actions()}
    <RequestCardButton variant="quiet" icon="close" onclick={() => onDecide({ type: 'decline' })}>
      {m.common_cancel()}
    </RequestCardButton>
    <RequestCardButton
      variant="primary"
      icon={hostKeyChanged ? 'ban' : 'check'}
      disabled={!canConfirm}
      onclick={confirm}
    >
      {hostKeyChanged ? m.ssh_execution_approval_blocked() : m.ssh_execution_approval_connect()}
    </RequestCardButton>
  {/snippet}
</RequestCard>
