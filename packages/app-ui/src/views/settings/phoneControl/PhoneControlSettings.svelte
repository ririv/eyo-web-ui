<script lang="ts">
  import { getContext } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { slide } from 'svelte/transition';
  import { Switch, useMediaQuery } from '@ririv/shared-kit-svelte';
  import {
    Accessibility,
    Check,
    KeyRound,
    LoaderCircle,
    Plug,
    RefreshCw,
    Settings,
    ShieldCheck,
    Usb,
    Smartphone,
    Unplug,
  } from '@lucide/svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import {
    createPhoneControlApi,
    isAdbDeviceInfoUnavailable,
    type AdbStatus,
    type PhoneControlService,
    type PhonePrivilegedSource,
    type PhoneControlStatus,
    type ShizukuStatus,
  } from '$lib/android/phoneControl';
  import { createSystemPermissionsApi } from '$lib/android/systemPermissions';
  import { usePhoneControlState } from './phoneControlState.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime.js';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';
  import SettingsField from '../components/SettingsField.svelte';
  import SettingsSteps from '../components/SettingsSteps.svelte';
  import FloatingAssistantRow from './FloatingAssistantRow.svelte';
  import SettingsInput from '../components/SettingsInput.svelte';
  import {
    APP_BLOCK_BUTTON_DANGER_CLASS,
    APP_BLOCK_BUTTON_PRIMARY_CLASS,
    APP_BLOCK_BUTTON_SECONDARY_CLASS,
    APP_INLINE_BUTTON_CLASS,
  } from '$lib/styles/appControls';

  let {
    presentation = { type: 'settings' },
  }: {
    presentation?: { type: 'settings' } | {
      type: 'setup';
      onFinish: () => void;
      methodsExpanded: boolean;
      onMethodsExpandedChange: (expanded: boolean) => void;
    };
  } = $props();
  const setupMethodsId = $props.id();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const adbDetailMotion = $derived({ duration: reducedMotion.matches ? 0 : 200, easing: cubicOut });
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const api = createPhoneControlApi(bridge);
  const systemPermissions = createSystemPermissionsApi(bridge);
  /** 来源切换以所在行命名，失败提示据此落在对应行。 */
  type Operation =
    | 'authorize'
    | 'accessibility'
    | 'accessibilityGrant'
    | 'adb'
    | 'shizuku'
    | 'pair'
    | 'openDeviceInfo'
    | 'openSettings'
    | 'connect'
    | 'disconnect';
  let pairingCode = $state('');
  let pairingState = $state<'idle' | 'retry' | 'paired'>('idle');
  const control = usePhoneControlState<Operation>(api.status, (status) => {
    if (status.privilegedSource !== 'adb') {
      pairingCode = '';
      pairingState = 'idle';
    } else if (status.adb.type === 'active') {
      const state = status.adb.connection.type;
      if (state === 'waitingForWireless' || state === 'disconnected' || state === 'connected' ||
        (pairingState === 'paired' && (state === 'pairingRequired' || state === 'failed'))) {
        pairingState = 'idle';
      }
    }
  });
  const view = $derived(control.view);
  const busy = $derived(control.busy);
  const setupComplete = $derived(
    view.type === 'ready' && view.status.authorized && view.status.services.length > 0,
  );
  const run = control.run;

  /** 最近一次失败若来自给定操作，返回原因，用于就地提示。 */
  function failureOf(...operations: (Operation | 'refresh')[]): string | undefined {
    const failure = control.failure;
    return failure && operations.includes(failure.operation) ? failure.message : undefined;
  }

  /** 行下方展开块的内容：状态只在所选来源打开后给出；提示说明失败原因或无法启用的原因。 */
  type RowState = { status?: string; alert?: string };

  function accessibilityState(status: PhoneControlStatus): RowState {
    const failure = failureOf('accessibility', 'accessibilityGrant');
    if (!status.accessibilityEnabled) return { alert: failure };
    switch (status.accessibility.type) {
      case 'unsupported': return { alert: failure };
      case 'permissionRequired':
        return { alert: failure ?? m.phone_control_accessibility_permission_required() };
      case 'connecting': return { status: m.local_adb_connecting(), alert: failure };
      case 'connected': return { status: m.android_backend_connected(), alert: failure };
    }
  }

  function adbState(status: PhoneControlStatus): RowState {
    const failure = failureOf('adb', 'openSettings');
    if (status.adb.type === 'active') {
      const connection = status.adb.connection;
      const label = adbStatusLabel(status.adb);
      if (connection.type === 'waitingForWireless' || connection.type === 'pairingRequired')
        return { alert: failure ?? label };
      return {
        status: label,
        alert: failure ?? (connection.type === 'failed' ? connection.message : undefined),
      };
    }
    return {
      alert: failure ?? (status.adb.type === 'unsupported' ? m.local_adb_unsupported() : undefined),
    };
  }

  function adbStatusLabel(adb: Extract<AdbStatus, { type: 'active' }>): string {
    switch (adb.connection.type) {
      case 'connected':
        return m.local_adb_connected({ port: adb.connection.port });
      case 'connecting':
        return m.local_adb_connecting();
      case 'discovering':
        return m.local_adb_discovering();
      case 'waitingForWireless':
        return m.local_adb_waiting_wireless();
      case 'pairingRequired':
        return m.local_adb_pairing_required();
      case 'failed':
        return m.local_adb_connection_failed();
      case 'disconnected':
        return m.local_adb_disconnected();
    }
  }

  function adbDetailMode(adb: AdbStatus): 'wireless' | 'pair' | 'paired' | 'none' {
    if (adb.type !== 'active') return 'none';
    switch (adb.connection.type) {
      case 'connected':
        return 'none';
      case 'connecting':
        return pairingState === 'paired' ? 'paired' : 'none';
      case 'discovering':
        if (pairingState === 'paired') return 'paired';
        return pairingState === 'retry' ? 'pair' : 'wireless';
      case 'pairingRequired':
        return 'pair';
      case 'failed':
        return pairingState === 'retry' ? 'pair' : 'wireless';
      case 'disconnected':
      case 'waitingForWireless':
        return 'wireless';
    }
  }

  function shizukuTitle(shizuku: ShizukuStatus): string {
    if (shizuku.type === 'unavailable' || shizuku.type === 'unsupported') return 'Shizuku / Sui';
    return shizuku.source === 'sui' ? 'Sui' : 'Shizuku';
  }

  function shizukuState(status: PhoneControlStatus): RowState {
    const failure = failureOf('shizuku', 'connect', 'disconnect');
    const shizuku = status.shizuku;
    if (shizuku.type === 'unsupported')
      return { alert: failure ?? m.android_backend_unsupported() };
    if (shizuku.type === 'unavailable')
      return { alert: failure ?? m.android_backend_unavailable() };
    if (status.privilegedSource !== 'shizuku') return { alert: failure };
    return {
      status:
        shizuku.type === 'connected'
          ? m.android_backend_connected()
          : m.android_backend_not_connected(),
      alert: failure,
    };
  }

  function serviceLabel(service: PhoneControlService, status: PhoneControlStatus): string {
    switch (service) {
      case 'accessibility':
        return m.phone_control_service_accessibility();
      case 'adb':
        return m.local_adb_title();
      case 'shizuku':
        return shizukuTitle(status.shizuku);
    }
  }

  /** 只展示宿主判定为可用的方式；各项能力的检测与开启归各自的权限行。 */
  function servicesStatus(status: PhoneControlStatus): string {
    if (status.services.length === 0) return m.phone_control_services_none();
    const services = new Intl.ListFormat(getLocale(), {
      type: 'conjunction',
      style: 'narrow',
    }).format(status.services.map((service) => serviceLabel(service, status)));
    return m.phone_control_services({ services });
  }

  /** 未检测到 Shizuku/Sui 时不列出，除非它仍是当前来源。 */
  function showShizuku(status: PhoneControlStatus): boolean {
    return status.shizuku.type !== 'unavailable' || status.privilegedSource === 'shizuku';
  }

  function shizukuSelectable(
    shizuku: ShizukuStatus,
  ): shizuku is Exclude<ShizukuStatus, { type: 'unavailable' | 'unsupported' }> {
    return shizuku.type !== 'unavailable' && shizuku.type !== 'unsupported';
  }

  function toggleChannel(channel: Exclude<PhonePrivilegedSource, 'disabled'> | 'accessibility', checked: boolean) {
    void run(channel, async () => {
      const status = channel === 'accessibility'
        ? await api.setAccessibilityEnabled(checked)
        : await api.selectPrivilegedSource(checked ? channel : 'disabled');
      // 引导只有在用户明确选中方式后开启 App 内授权；展开和系统权限仍是独立操作。
      return presentation.type === 'setup' && checked && !status.authorized
        ? api.authorize(true)
        : status;
    });
  }

  function channelChecked(status: PhoneControlStatus, enabled: boolean) {
    return enabled && (presentation.type === 'settings' || status.authorized);
  }

  function pair() {
    void run('pair', async () => {
      pairingState = 'retry';
      const code = pairingCode;
      if (!/^[0-9]{6}$/.test(code)) throw new Error(m.local_adb_invalid_code());
      const status = await api.pairAdb(code);
      pairingCode = '';
      pairingState = 'paired';
      return status;
    });
  }

  function openDeviceInfo() {
    void run('openDeviceInfo', async () => {
      try {
        return await api.openAdbDeviceInfo();
      } catch (error) {
        if (isAdbDeviceInfoUnavailable(error)) {
          throw new Error(m.local_adb_device_info_unavailable());
        }
        throw error;
      }
    });
  }

  function grantAccessibility() {
    void run('accessibilityGrant', async () => {
      await systemPermissions.grant('accessibility');
      return api.status();
    });
  }
</script>

{#snippet refreshError()}
  <div class="space-y-3 p-3">
    {#if failureOf('refresh')}
      <p class="text-xs leading-relaxed text-danger" role="alert">{failureOf('refresh')}</p>
    {/if}
    <button
      type="button"
      class={APP_BLOCK_BUTTON_SECONDARY_CLASS}
      disabled={busy}
      onclick={control.refresh}><RefreshCw size={16} />{m.local_adb_refresh()}</button
    >
  </div>
{/snippet}

{#snippet channels(status: PhoneControlStatus)}
  {@const shizuku = status.shizuku}
  {@const adbRow = adbState(status)}
  {@const adbDetailKind = adbDetailMode(status.adb)}
  {#snippet openAdbSettings(buttonClass: string)}
    <button
      type="button"
      class={buttonClass}
      disabled={busy}
      onclick={() => void run('openSettings', api.openAdbSettings)}
      ><Settings size={16} />{m.local_adb_open_settings()}</button
    >
  {/snippet}
  {#snippet adbDetail()}
    {#if adbDetailKind === 'wireless'}
      {#snippet developerOptionsStep()}
        <div class="space-y-1">
          <p class="text-sm font-medium text-text-primary">{m.local_adb_developer_options_step()}</p>
          <p>{m.local_adb_enable_developer_options()}</p>
          <button
            type="button"
            class="{APP_INLINE_BUTTON_CLASS} min-h-9"
            disabled={busy}
            onclick={openDeviceInfo}
          ><Smartphone size={16} />{m.local_adb_open_device_info()}</button>
          {#if failureOf('openDeviceInfo')}
            <p class="text-danger" role="alert">{failureOf('openDeviceInfo')}</p>
          {/if}
        </div>
      {/snippet}
      {#snippet wirelessDebuggingStep()}
        <div class="space-y-1">
          <p class="text-sm font-medium text-text-primary">{m.local_adb_wireless_step()}</p>
          <p>{m.local_adb_step_enable()}</p>
          {@render openAdbSettings(`${APP_INLINE_BUTTON_CLASS} min-h-9`)}
        </div>
      {/snippet}
      <!-- 已开启开发者选项的用户可直接做第二步。 -->
      <div class="py-1" transition:slide={adbDetailMotion}>
        <SettingsSteps steps={[developerOptionsStep, wirelessDebuggingStep]} spacing="roomy" />
      </div>
    {:else if adbDetailKind === 'pair'}
      <div class="flex flex-col gap-2" transition:slide={adbDetailMotion}>
        {#snippet openPairingInSplitScreen()}
          <strong class="font-black text-text-secondary">{m.local_adb_split_screen()}</strong>{m.local_adb_step_pair_after_split_screen()}
        {/snippet}
        <SettingsSteps
          steps={[m.local_adb_step_enable_for_pairing(), openPairingInSplitScreen, m.local_adb_step_connect()]}
        />
        {@render openAdbSettings(APP_BLOCK_BUTTON_SECONDARY_CLASS)}
        <SettingsField
          id="adb-pairing-code"
          label={m.local_adb_pairing_code()}
          error={failureOf('pair')}
        >
          <SettingsInput
            id="adb-pairing-code"
            type="text"
            value={pairingCode}
            onInput={(value) => {
              pairingCode = value;
              if (failureOf('pair')) control.clearFailure();
            }}
            disabled={busy}
          />
        </SettingsField>
        <button
          type="button"
          class={APP_BLOCK_BUTTON_SECONDARY_CLASS}
          disabled={busy}
          aria-live="polite"
          onclick={pair}
        >
          {#if control.working === 'pair'}
            <LoaderCircle size={16} class="animate-spin motion-reduce:animate-none" />
            {m.local_adb_pairing()}
          {:else}
            <KeyRound size={16} />{m.local_adb_pair()}
          {/if}
        </button>
      </div>
    {:else if adbDetailKind === 'paired'}
      <p
        class="flex items-center gap-2 text-xs text-text-secondary"
        role="status"
        transition:slide={adbDetailMotion}
      >
        <Check size={16} />{m.local_adb_paired()}
      </p>
    {/if}
  {/snippet}
  {#snippet shizukuDetail()}
    {#if shizukuSelectable(shizuku)}
      {#if shizuku.type === 'connected'}
        <button
          type="button"
          class={APP_BLOCK_BUTTON_SECONDARY_CLASS}
          disabled={busy}
          onclick={() => void run('disconnect', api.disconnectShizuku)}
          ><Unplug size={16} />{m.android_backend_disconnect()}</button
        >
      {:else}
        <!-- root 身份用危险样式和明确文案确认，不会从 shell 自动升级。 -->
        <button
          type="button"
          class={shizuku.identity === 'root'
            ? APP_BLOCK_BUTTON_DANGER_CLASS
            : APP_BLOCK_BUTTON_PRIMARY_CLASS}
          disabled={busy}
          onclick={() => void run('connect', () => api.connectShizuku(shizuku.identity))}
          ><Plug size={16} />{shizuku.identity === 'root'
            ? m.android_backend_connect_root()
            : m.android_backend_connect_shell()}</button
        >
      {/if}
    {/if}
  {/snippet}
  {#if status.accessibility.type !== 'unsupported'}
    {@const accessibilityRow = accessibilityState(status)}
    {#snippet accessibilityDetail()}
      <button
        type="button"
        class={APP_BLOCK_BUTTON_SECONDARY_CLASS}
        disabled={busy}
        onclick={grantAccessibility}
        ><Settings size={16} />{m.phone_control_accessibility_grant()}</button
      >
    {/snippet}
    <div inert={busy}>
      <SettingsRow
        icon={Accessibility}
        title={m.phone_control_service_accessibility()}
        description={m.phone_control_accessibility_description()}
        status={accessibilityRow.status}
        alert={accessibilityRow.alert}
        detail={status.accessibilityEnabled &&
        status.accessibility.type === 'permissionRequired'
          ? accessibilityDetail
          : undefined}
      >
        {#snippet trailing()}
          <Switch
            bind:checked={
              () => channelChecked(status, status.accessibilityEnabled),
              (checked: boolean) => toggleChannel('accessibility', checked)
            }
            label={m.phone_control_service_accessibility()}
            disabled={busy}
          />
        {/snippet}
      </SettingsRow>
    </div>
  {/if}
  <div inert={busy}>
    <SettingsRow
      icon={Usb}
      title={m.local_adb_title()}
      description={m.local_adb_description()}
      status={adbRow.status}
      alert={adbRow.alert}
      detail={status.adb.type === 'active' ? adbDetail : undefined}
    >
      {#snippet trailing()}
        <Switch
          bind:checked={
            () => channelChecked(status, status.privilegedSource === 'adb'),
            (checked: boolean) => toggleChannel('adb', checked)
          }
          label={m.local_adb_title()}
          disabled={busy || status.adb.type === 'unsupported'}
        />
      {/snippet}
    </SettingsRow>
  </div>
  {#if showShizuku(status)}
    <div inert={busy}>
      <SettingsRow
        icon={ShieldCheck}
        title={shizukuTitle(status.shizuku)}
        description={m.android_backend_description()}
        status={shizukuState(status).status}
        alert={shizukuState(status).alert}
        detail={status.privilegedSource === 'shizuku' && shizukuSelectable(shizuku)
          ? shizukuDetail
          : undefined}
      >
        {#snippet trailing()}
          <Switch
            bind:checked={
              () => channelChecked(status, status.privilegedSource === 'shizuku'),
              (checked: boolean) => toggleChannel('shizuku', checked)
            }
            label={shizukuTitle(status.shizuku)}
            disabled={busy || (status.privilegedSource !== 'shizuku' && !shizukuSelectable(status.shizuku))}
          />
        {/snippet}
      </SettingsRow>
    </div>
  {/if}
{/snippet}

{#if presentation.type === 'setup'}
  <div class="space-y-4">
    <SettingsGroup>
      <SettingsRow
        title={m.welcome_phone_offer_action()}
        disclosure={{ id: setupMethodsId, expanded: presentation.methodsExpanded }}
        onclick={() => presentation.type === 'setup' &&
          presentation.onMethodsExpandedChange(!presentation.methodsExpanded)}
      >
        {#snippet detail()}
          {#if view.type === 'ready'}
            {@render channels(view.status)}
          {:else if view.type === 'error'}
            {@render refreshError()}
          {:else}
            <p role="status" class="text-xs text-text-secondary">{m.welcome_phone_loading()}</p>
          {/if}
        {/snippet}
      </SettingsRow>
    </SettingsGroup>
    <button
      class="{setupComplete
        ? APP_BLOCK_BUTTON_PRIMARY_CLASS
        : APP_BLOCK_BUTTON_SECONDARY_CLASS} min-h-11"
      type="button"
      onclick={presentation.onFinish}
      >{setupComplete ? m.welcome_continue() : m.welcome_phone_offer_skip()}</button
    >
  </div>
{:else if view.type === 'error'}
  <SettingsGroup>{@render refreshError()}</SettingsGroup>
{:else if view.type === 'ready'}
  {@const status = view.status}
  <!-- 总开关不改变无障碍或特权通道的配置。 -->
  <SettingsGroup>
    <SettingsRow
      icon={Smartphone}
      title={m.phone_control_authorize_title()}
      description={m.phone_control_authorize_description()}
      status={status.authorized ? servicesStatus(status) : undefined}
      alert={failureOf('authorize')}
    >
      {#snippet trailing()}
        <!-- 函数绑定让开关只反映宿主状态；切换失败时不会停在乐观值上。 -->
        <Switch
          bind:checked={
            () => status.authorized,
            (checked: boolean) => void run('authorize', () => api.authorize(checked))
          }
          label={m.phone_control_authorize_title()}
          disabled={busy}
        />
      {/snippet}
    </SettingsRow>
    <FloatingAssistantRow />
  </SettingsGroup>
  <SettingsGroup title={m.phone_control_channel_title()}>
    {@render channels(status)}
  </SettingsGroup>
{/if}
