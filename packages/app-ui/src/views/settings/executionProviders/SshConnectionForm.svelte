<script lang="ts">
  import { cubicOut } from 'svelte/easing';
  import { slide } from 'svelte/transition';
  import { ChevronDown } from '@lucide/svelte';
  import { Checkbox, Switch, useMediaQuery } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { APP_SETTINGS_FORM_STACK_CLASS } from '$lib/styles/appControls';
  import SettingsField from '../components/SettingsField.svelte';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsInput from '../components/SettingsInput.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';
  import SettingsSegmented from '../components/SettingsSegmented.svelte';
  import type { SshConnectionEditor } from './sshConnectionEditor.svelte';

  let { editor, remoteDesktopAvailable }: {
    editor: SshConnectionEditor;
    remoteDesktopAvailable: boolean;
  } = $props();
  const remoteDesktopPortDetailId = $props.id();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  let remoteDesktopPortExpanded = $state(false);
  const remoteDesktopEnabled = $derived(editor.remoteDesktop.type === 'enabled');

  const authenticationOptions = $derived([
    { id: 'password', label: m.execution_provider_auth_password() },
    { id: 'privateKeyFile', label: m.execution_provider_auth_private_key() },
  ]);
  const verificationOptions = $derived([
    { id: 'firstUse', label: m.execution_provider_verify_first_use() },
    { id: 'sha256Fingerprint', label: m.execution_provider_verify_fingerprint() },
    { id: 'knownHostsFile', label: m.execution_provider_verify_known_hosts() },
  ]);
  const executionModeOptions = $derived([
    { id: 'direct', label: m.execution_provider_mode_direct() },
    ...(editor.remoteCodexSshEnabled
      ? [{ id: 'codexExecServer', label: m.execution_provider_mode_codex() }]
      : []),
  ]);
</script>

<!-- 新建或配置名由设置页标题栏显示，这里不重复分组标题。 -->
<SettingsGroup description={m.execution_provider_ssh_description()}>
  <SettingsField id="execution-provider-name" label={m.execution_provider_name()}>
    <SettingsInput
      id="execution-provider-name"
      value={editor.displayName}
      placeholder={m.execution_provider_name_placeholder()}
      disabled={!editor.supportsSsh}
      onInput={(value) => {
        editor.displayName = value;
        editor.resetConnectionState();
      }}
    />
  </SettingsField>
  <SettingsField id="execution-provider-host" label={m.execution_provider_host()}>
    <SettingsInput
      id="execution-provider-host"
      value={editor.host}
      placeholder="192.168.1.8"
      mono
      disabled={!editor.supportsSsh}
      onInput={(value) => {
        editor.host = value;
        editor.resetConnectionState();
      }}
    />
  </SettingsField>
  <SettingsField id="execution-provider-port" label={m.execution_provider_port()}>
    <SettingsInput
      id="execution-provider-port"
      value={editor.port}
      placeholder="22"
      mono
      disabled={!editor.supportsSsh}
      onInput={(value) => {
        editor.port = value;
        editor.resetConnectionState();
      }}
    />
  </SettingsField>
  <SettingsField id="execution-provider-username" label={m.execution_provider_username()}>
    <SettingsInput
      id="execution-provider-username"
      value={editor.username}
      disabled={!editor.supportsSsh}
      onInput={(value) => {
        editor.username = value;
        editor.resetConnectionState();
      }}
    />
  </SettingsField>
</SettingsGroup>

{#if remoteDesktopAvailable}
  {#snippet remoteDesktopPortDetail()}
    {#if editor.remoteDesktop.type === 'enabled'}
      <SettingsField id="execution-provider-vnc-port" label={m.execution_provider_remote_desktop_port()}>
        <SettingsInput
          id="execution-provider-vnc-port"
          value={editor.remoteDesktop.port}
          placeholder="5900"
          mono
          onInput={(value) => editor.setRemoteDesktopPort(value)}
        />
      </SettingsField>
    {/if}
  {/snippet}
  <SettingsGroup title={m.execution_provider_remote_desktop_title()}>
    <SettingsRow
      title={m.execution_provider_remote_desktop_auto()}
      disclosure={remoteDesktopEnabled
        ? { id: remoteDesktopPortDetailId, expanded: remoteDesktopPortExpanded }
        : undefined}
      onclick={remoteDesktopEnabled ? () => (remoteDesktopPortExpanded = !remoteDesktopPortExpanded) : undefined}
      detail={remoteDesktopEnabled ? remoteDesktopPortDetail : undefined}
    >
      {#snippet endControl()}
        <Switch
          label={m.execution_provider_remote_desktop_auto()}
          checked={remoteDesktopEnabled}
          onChange={(enabled: boolean) => {
            remoteDesktopPortExpanded = false;
            editor.setAutoRemoteDesktop(enabled);
          }}
        />
      {/snippet}
    </SettingsRow>
    {#if editor.remoteDesktop.type === 'enabled' && editor.authenticationMethod === 'password'}
      <SettingsRow
        title={m.execution_provider_remote_desktop_reuse_ssh_password()}
        description={m.execution_provider_remote_desktop_reuse_ssh_password_description()}
      >
        {#snippet endControl()}
          <Switch
            label={m.execution_provider_remote_desktop_reuse_ssh_password()}
            checked={editor.remoteDesktop.type === 'enabled' && editor.remoteDesktop.macScreenSharingAuth === 'reuseSshPassword'}
            onChange={(enabled: boolean) => editor.setReuseSshPasswordForMac(enabled)}
          />
        {/snippet}
      </SettingsRow>
    {/if}
  </SettingsGroup>
{/if}

<SettingsGroup title={m.execution_provider_auth_title()}>
  <SettingsField
    id="execution-provider-auth-method"
    label={m.execution_provider_auth_method()}
    group
  >
    <SettingsSegmented
      id="execution-provider-auth-method"
      options={authenticationOptions}
      value={editor.authenticationMethod}
      onSelect={(value) => editor.setAuthenticationMethod(value)}
    />
  </SettingsField>
  {#if editor.authenticationMethod === 'password'}
    <SettingsField id="execution-provider-password" label={m.execution_provider_password()}>
      <SettingsInput
        id="execution-provider-password"
        type="password"
        value={editor.password}
        placeholder={editor.canUseSavedPassword ? m.execution_provider_password_saved_hint() : undefined}
        disabled={!editor.supportsSsh}
        onInput={(value) => {
          editor.password = value;
          editor.resetConnectionState(false);
        }}
      />
      {#if editor.passwordStorage.type === 'saved' || editor.passwordStorage.type === 'notSaved'}
        <div class="mt-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-sm text-text-secondary">
          {#if editor.passwordStorage.type === 'notSaved' || editor.password.length > 0}
            <label class="col-start-1 row-start-1 flex min-h-9 min-w-0 items-center gap-2">
              <Checkbox
                animatedCheckmark={{ color: 'var(--color-primary-button-foreground)' }}
                bind:checked={editor.rememberPassword}
              />
              {m.execution_provider_remember_password()}
            </label>
          {/if}
          {#if editor.passwordStorage.type === 'saved'}
            <button
              type="button"
              class="col-start-2 row-start-1 min-h-9 rounded-control px-2 hover:bg-surface-hover"
              disabled={!editor.connectionCanStart}
              onclick={() => editor.forgetPassword()}
            >{m.execution_provider_forget_password()}</button>
          {/if}
        </div>
      {:else if editor.passwordStorage.type === 'failed' || editor.passwordStorage.type === 'unavailable'}
        <p role="status" class="mt-2 text-xs text-text-secondary">{editor.passwordStorage.message}</p>
      {/if}
    </SettingsField>
  {:else}
    <SettingsField id="execution-provider-key-path" label={m.execution_provider_key_path()}>
      <SettingsInput
        id="execution-provider-key-path"
        value={editor.privateKeyPath}
        placeholder="/data/user/0/.../id_ed25519"
        mono
        disabled={!editor.supportsSsh}
        onInput={(value) => {
          editor.privateKeyPath = value;
          editor.resetConnectionState();
        }}
      />
    </SettingsField>
    <SettingsField
      id="execution-provider-key-passphrase"
      label={m.execution_provider_key_passphrase()}
    >
      <SettingsInput
        id="execution-provider-key-passphrase"
        type="password"
        value={editor.privateKeyPassphrase}
        disabled={!editor.supportsSsh}
        onInput={(value) => {
          editor.privateKeyPassphrase = value;
          editor.resetConnectionState(false);
        }}
      />
    </SettingsField>
  {/if}
</SettingsGroup>

{#if editor.remoteCodexSshEnabled || !editor.executionModeEnabled}
  <SettingsGroup
    title={m.execution_provider_mode_title()}
    description={!editor.executionModeEnabled
      ? m.execution_provider_mode_codex_disabled()
      : editor.executionMode === 'direct'
        ? m.execution_provider_mode_direct_description()
        : m.execution_provider_mode_codex_description()}
  >
    <SettingsField id="execution-provider-mode" label={m.execution_provider_mode_label()} group>
      <SettingsSegmented
        id="execution-provider-mode"
        options={executionModeOptions}
        value={editor.executionMode}
        onSelect={(value) => editor.setExecutionMode(value)}
      />
    </SettingsField>
  </SettingsGroup>
{/if}

<div class="min-w-0">
  <button
    type="button"
    class="flex w-full items-center justify-between rounded-list-row px-3 py-2.5 text-sm text-text-secondary transition-colors duration-[var(--motion-fast)] hover:bg-surface-hover"
    aria-expanded={editor.advancedOpen}
    onclick={() => (editor.advancedOpen = !editor.advancedOpen)}
  >
    <span>{m.execution_provider_advanced_title()}</span>
    <ChevronDown
      size={17}
      class="transition-transform duration-[var(--motion-fast)] motion-reduce:transition-none {editor.advancedOpen
        ? 'rotate-180'
        : ''}"
    />
  </button>

  {#if editor.advancedOpen}
    <!-- 把分组间距也纳入高度过渡，避免开始展开或收起结束时跳动。 -->
    <div class="flow-root pt-6" transition:slide={{ duration: reducedMotion.matches ? 0 : 200, easing: cubicOut }}>
      <div class={APP_SETTINGS_FORM_STACK_CLASS}>
        <SettingsGroup title={m.execution_provider_host_verification_title()}>
          <SettingsField
            id="execution-provider-verification-method"
            label={m.execution_provider_host_verification_method()}
            group
          >
            <SettingsSegmented
              id="execution-provider-verification-method"
              options={verificationOptions}
              value={editor.verificationMethod}
              onSelect={(value) => editor.setVerificationMethod(value)}
            />
            {#snippet description()}{m.execution_provider_first_use_description()}{/snippet}
          </SettingsField>
          {#if editor.verificationMethod === 'sha256Fingerprint'}
            <SettingsField id="execution-provider-fingerprint" label={m.execution_provider_fingerprint()}>
              <SettingsInput
                id="execution-provider-fingerprint"
                value={editor.fingerprint}
                placeholder="SHA256:…"
                mono
                disabled={!editor.supportsSsh}
                onInput={(value) => {
                  editor.fingerprint = value;
                  editor.resetConnectionState();
                }}
              />
            </SettingsField>
          {:else if editor.verificationMethod === 'knownHostsFile'}
            <SettingsField
              id="execution-provider-known-hosts-path"
              label={m.execution_provider_known_hosts_path()}
            >
              <SettingsInput
                id="execution-provider-known-hosts-path"
                value={editor.knownHostsPath}
                placeholder="/data/user/0/.../known_hosts"
                mono
                disabled={!editor.supportsSsh}
                onInput={(value) => {
                  editor.knownHostsPath = value;
                  editor.resetConnectionState();
                }}
              />
            </SettingsField>
          {/if}
        </SettingsGroup>

        {#if editor.remoteCodexSshEnabled && editor.executionMode === 'codexExecServer'}
          <SettingsGroup>
            <SettingsField
              id="execution-provider-remote-command"
              label={m.execution_provider_remote_command()}
            >
              <SettingsInput
                id="execution-provider-remote-command"
                value={editor.remoteCommand}
                mono
                multiline
                rows={3}
                disabled={!editor.supportsSsh}
                onInput={(value) => {
                  editor.remoteCommand = value;
                  editor.resetConnectionState();
                }}
              />
              {#snippet description()}{m.execution_provider_remote_command_description()}{/snippet}
            </SettingsField>
          </SettingsGroup>
        {/if}
      </div>
    </div>
  {/if}
</div>
