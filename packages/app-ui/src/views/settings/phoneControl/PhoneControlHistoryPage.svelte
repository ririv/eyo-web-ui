<script lang="ts">
  import { getContext, onMount } from 'svelte';
  import { ArrowUpRight, RefreshCw, Trash2 } from '@lucide/svelte';
  import { Switch } from '@ririv/shared-kit-svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import {
    clearPhoneControlHistory,
    readPhoneControlHistory,
    setPhoneControlHistoryEnabled,
    type PhoneControlFailureReason,
    type PhoneControlHistoryEntry,
    type PhoneControlHistoryPage,
    type PhoneControlHistoryPoint,
  } from '$lib/android/phoneControlHistory';
  import * as m from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime.js';
  import { APP_BLOCK_BUTTON_SECONDARY_CLASS, APP_PAGE_BACK_CONTROL_CLASS } from '$lib/styles/appControls';
  import { dialogStore } from '$lib/stores/dialogStore.svelte';
  import { openSession } from '$lib/navigation/openSession';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const disclosurePrefix = $props.id();
  let sessions = $state.raw(bridge.getSessionSnapshot());
  let expandedId = $state<number | null>(null);
  type View =
    | { type: 'loading' }
    | { type: 'error' }
    | { type: 'ready'; page: PhoneControlHistoryPage };
  let view = $state<View>({ type: 'loading' });
  type Request = 'refresh' | 'more' | 'recording' | 'clear';
  let request = $state<Request | null>(null);
  let failedRequest = $state<Request | null>(null);

  const labels = {
    primaryScreenshot: m.phone_control_history_primary_screenshot,
    primaryUiTree: m.phone_control_history_primary_ui_tree,
    primaryTouch: m.phone_control_history_primary_touch,
    primaryKey: m.phone_control_history_primary_key,
    primaryTap: m.phone_control_history_primary_tap,
    primaryLongPress: m.phone_control_history_primary_long_press,
    primarySwipe: m.phone_control_history_primary_swipe,
    primaryBack: m.phone_control_history_primary_back,
    primaryHome: m.phone_control_history_primary_home,
    displayOpen: m.phone_control_history_display_open,
    displayLaunch: m.phone_control_history_display_launch,
    displayScreenshot: m.phone_control_history_display_screenshot,
    displayUiTree: m.phone_control_history_display_ui_tree,
    displayTouch: m.phone_control_history_display_touch,
    displayKey: m.phone_control_history_display_key,
    displayTap: m.phone_control_history_display_tap,
    displayLongPress: m.phone_control_history_display_long_press,
    displaySwipe: m.phone_control_history_display_swipe,
    displayBack: m.phone_control_history_display_back,
    displayHome: m.phone_control_history_display_home,
    shell: m.phone_control_history_shell,
  } satisfies Record<PhoneControlHistoryEntry['operation'], () => string>;
  const results = {
    succeeded: m.phone_control_history_succeeded,
    failed: m.phone_control_history_failed,
    interrupted: m.phone_control_history_interrupted,
  } satisfies Record<PhoneControlHistoryEntry['result'], () => string>;
  const failureLabels = {
    authorizationRequired: m.phone_control_history_reason_authorization,
    connectionUnavailable: m.phone_control_history_reason_connection,
    screenshotRequired: m.phone_control_history_reason_screenshot_required,
    screenshotUnavailable: m.phone_control_history_reason_screenshot_unavailable,
    unsupported: m.phone_control_history_reason_unsupported,
    timeout: m.phone_control_history_reason_timeout,
    commandFailed: m.phone_control_history_reason_command,
    systemDenied: m.phone_control_history_reason_system_denied,
    operationFailed: m.phone_control_history_reason_generic,
  } satisfies Record<PhoneControlFailureReason, () => string>;
  const time = $derived(new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'medium' }));
  const percent = $derived(new Intl.NumberFormat(getLocale(), { style: 'percent', maximumFractionDigits: 2 }));
  const duration = $derived(new Intl.NumberFormat(getLocale()));
  const keyNames: Record<number, () => string> = {
    3: m.phone_control_history_key_home,
    4: m.phone_control_history_key_back,
    24: m.phone_control_history_key_volume_up,
    25: m.phone_control_history_key_volume_down,
    26: m.phone_control_history_key_power,
    66: m.phone_control_history_key_enter,
  };

  function pointPair(point: PhoneControlHistoryPoint) {
    return `(${percent.format(point.x)}, ${percent.format(point.y)})`;
  }

  function position(point: PhoneControlHistoryPoint) {
    return m.phone_control_history_detail_point({ x: percent.format(point.x), y: percent.format(point.y) });
  }

  function describeDetail(entry: PhoneControlHistoryEntry): string | undefined {
    const detail = entry.detail;
    switch (detail?.type) {
      case 'tap':
        return position(detail.point);
      case 'longPress':
        return m.phone_control_history_detail_long_press({
          point: position(detail.point), duration: duration.format(detail.durationMs),
        });
      case 'swipe':
        return m.phone_control_history_detail_swipe({
          from: pointPair(detail.from), to: pointPair(detail.to), duration: duration.format(detail.durationMs),
        });
      case 'key':
        return m.phone_control_history_detail_key({
          name: keyNames[detail.code]?.() ?? detail.name.replace(/^KEYCODE_/, '').replaceAll('_', ' '),
          code: String(detail.code),
        });
      case 'app':
        return detail.component;
      case 'shell':
      case undefined:
        return undefined;
    }
  }

  async function run(kind: Request, load: () => Promise<PhoneControlHistoryPage>) {
    if (request !== null) return;
    request = kind;
    failedRequest = null;
    if (view.type === 'error') view = { type: 'loading' };
    try {
      const page = await load();
      view = { type: 'ready', page };
      if (kind === 'clear') expandedId = null;
    } catch {
      if (view.type === 'loading') view = { type: 'error' };
      else failedRequest = kind;
    } finally {
      request = null;
    }
  }

  const refresh = () => run('refresh', () => readPhoneControlHistory(bridge, null));
  const changeRecording = (enabled: boolean) =>
    run('recording', () => setPhoneControlHistoryEnabled(bridge, enabled));

  function loadMore() {
    if (view.type !== 'ready' || view.page.nextCursor === null) return;
    const { entries, nextCursor } = view.page;
    return run('more', async () => {
      const page = await readPhoneControlHistory(bridge, nextCursor);
      return { ...page, entries: [...entries, ...page.entries] };
    });
  }

  function confirmClear() {
    dialogStore.confirm({
      title: m.phone_control_history_clear(),
      message: m.phone_control_history_clear_confirm(),
      confirmText: m.phone_control_history_clear(),
      intent: 'danger',
      onConfirm: () => void run('clear', () => clearPhoneControlHistory(bridge)),
    });
  }

  function openEntryChat(threadId: string) {
    const state = bridge.getSessionSnapshot();
    if (state?.[threadId]) openSession(bridge, threadId);
  }

  onMount(() => {
    const unsubscribe = bridge.subscribe((state) => (sessions = state));
    void refresh();
    return unsubscribe;
  });
</script>

<div class="space-y-3">
  {#if view.type === 'ready'}
    <SettingsGroup>
      <SettingsRow title={m.phone_control_history_record()}>
        {#snippet trailing()}
          <Switch
            label={m.phone_control_history_record()}
            disabled={request !== null}
            bind:checked={() => view.type === 'ready' && view.page.enabled, (enabled) => void changeRecording(enabled)}
          />
        {/snippet}
      </SettingsRow>
    </SettingsGroup>
  {/if}
  <SettingsGroup title={m.phone_control_history_recent()} description={m.phone_control_history_local()}>
    {#snippet action()}
      <div class="flex shrink-0 items-center gap-1">
        <button
          type="button"
          class="{APP_PAGE_BACK_CONTROL_CLASS} enabled:hover:text-text-primary disabled:opacity-40"
          aria-label={m.local_adb_refresh()}
          title={m.local_adb_refresh()}
          disabled={request !== null}
          onclick={() => void refresh()}
        ><RefreshCw size={15} aria-hidden="true" /></button>
        <button
          type="button"
          class="{APP_PAGE_BACK_CONTROL_CLASS} enabled:hover:text-danger disabled:opacity-40"
          aria-label={m.phone_control_history_clear()}
          title={m.phone_control_history_clear()}
          disabled={request !== null || view.type !== 'ready' || view.page.entries.length === 0}
          onclick={confirmClear}
        ><Trash2 size={15} aria-hidden="true" /></button>
      </div>
    {/snippet}
    {#if view.type === 'loading'}
      <p class="px-3 py-4 text-sm text-text-muted" role="status">{m.chat_loading()}</p>
    {:else if view.type === 'error'}
      <p class="px-3 py-4 text-sm text-text-secondary" role="alert">{m.phone_control_history_load_failed()}</p>
    {:else if view.page.entries.length === 0}
      <p class="px-3 py-4 text-sm text-text-muted">{m.phone_control_history_empty()}</p>
    {:else}
      {#each view.page.entries as entry (entry.id)}
        {@const session = sessions?.[entry.threadId]}
        {@const title = session?.sessionItem.title || m.phone_control_history_unavailable_chat()}
        {@const metadata = m.phone_control_history_entry_detail({ title, time: time.format(entry.timeMs) })}
        {@const detailText = describeDetail(entry)}
        {@const command = entry.detail?.type === 'shell' ? entry.detail.command : undefined}
        {@const expandable = entry.detail !== undefined || entry.result === 'failed' || session !== undefined}
        {#snippet entryDetails()}
          <div class="flex min-w-0 gap-3 pt-2 pb-1" class:items-start={command !== undefined} class:items-center={command === undefined}>
            <div class="min-w-0 flex-1 space-y-2">
              {#if command}
                <pre class="selectable-content max-h-[55dvh] overflow-auto rounded-control bg-surface px-3 py-2 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap text-text-secondary">{command}</pre>
              {:else if detailText}
                <p class="selectable-content text-sm wrap-anywhere text-text-secondary">{detailText}</p>
              {/if}
              {#if entry.result === 'failed'}
                <p class="text-sm text-text-secondary">{failureLabels[entry.failureReason]()}</p>
              {:else if !detailText && !command}
                <p class="text-xs text-text-muted">{m.phone_control_history_detail_no_parameters()}</p>
              {/if}
            </div>
            {#if session}
              <button
                type="button"
                class="{APP_PAGE_BACK_CONTROL_CLASS} shrink-0 hover:text-text-primary"
                class:mt-0.5={command !== undefined}
                aria-label={m.phone_control_history_open_chat()}
                title={m.phone_control_history_open_chat()}
                onclick={() => openEntryChat(entry.threadId)}
              ><ArrowUpRight size={15} aria-hidden="true" /></button>
            {/if}
          </div>
        {/snippet}
        <SettingsRow
          title={labels[entry.operation]()}
          description={metadata}
          value={results[entry.result]()}
          disclosure={expandable ? { id: `${disclosurePrefix}-${entry.id}`, expanded: expandedId === entry.id } : undefined}
          onclick={expandable ? () => (expandedId = expandedId === entry.id ? null : entry.id) : undefined}
          detail={expandable ? entryDetails : undefined}
        />
      {/each}
    {/if}
  </SettingsGroup>
  {#if failedRequest}
    <p class="px-1 text-sm text-text-secondary" role="alert">
      {failedRequest === 'recording' || failedRequest === 'clear'
        ? m.phone_control_history_update_failed()
        : m.phone_control_history_load_failed()}
    </p>
  {/if}
  {#if view.type === 'ready' && view.page.nextCursor !== null}
    <button
      type="button"
      class={APP_BLOCK_BUTTON_SECONDARY_CLASS}
      disabled={request !== null}
      onclick={() => void loadMore()}
    >{request === 'more' ? m.chat_loading() : m.archived_sessions_load_more()}</button>
  {/if}
</div>
