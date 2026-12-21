<script lang="ts">
  import { systemTextInput } from '$lib/actions/systemTextInput';
  import { Plus, Save, Trash2 } from '@lucide/svelte';
  import { useMediaQuery } from '@ririv/shared-kit-svelte';
  import { cubicOut } from 'svelte/easing';
  import {
    APP_BLOCK_BUTTON_SECONDARY_CLASS,
    APP_ICON_CONTROL_CLASS,
  } from '$lib/styles/appControls';
  import SettingsGroup from '../../../views/settings/components/SettingsGroup.svelte';
  import SettingsField from '../../../views/settings/components/SettingsField.svelte';
  import SettingsInput from '../../../views/settings/components/SettingsInput.svelte';
  import SettingsSegmented from '../../../views/settings/components/SettingsSegmented.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import FormActions from '../controls/FormActions.svelte';

  let {
    onClose,
    onSave,
    initialConfig = null,
    submitLabel,
    submitPlacement = 'inline',
  } = $props<{
    /** 不传时不显示取消按钮，由外部负责收起。 */
    onClose?: () => void;
    onSave: (config: McpEditorConfig) => Promise<void>;
    initialConfig?: McpEditorConfig | null;
    /** 覆盖提交按钮文案，例如预填的新增草稿。 */
    submitLabel?: string;
    submitPlacement?: 'inline' | 'external';
  }>();

  type Transport = 'stdio' | 'streamable_http';
  type HeaderSource = 'value' | 'env';
  type KeyValueEntry = { key: string; value: string };
  type HeaderEntry = KeyValueEntry & { source: HeaderSource };
  type RowAppearance = { type: 'loaded' } | { type: 'inserted'; startHeight: number };
  type DraftRow<T> = { id: number; value: T; appearance: RowAppearance };
  type McpEditorConfig =
    | {
        transport: 'stdio';
        name: string;
        command: string;
        args: string[];
        env: Record<string, string>;
        cwd?: string;
        enabled: boolean;
      }
    | {
        transport: 'streamable_http';
        name: string;
        url: string;
        bearerTokenEnvVar?: string;
        httpHeaders: Record<string, string>;
        envHttpHeaders: Record<string, string>;
        enabled: boolean;
      };

  let name = $state('');
  let transport = $state<Transport>('stdio');
  let command = $state('');
  let args = $state<DraftRow<string>[]>([]);
  let envVars = $state<DraftRow<KeyValueEntry>[]>([]);
  let cwd = $state('');
  let url = $state('');
  let bearerTokenEnvVar = $state('');
  let headers = $state<DraftRow<HeaderEntry>[]>([]);
  let emptyArgs: HTMLElement | undefined = $state();
  let emptyEnv: HTMLElement | undefined = $state();
  let emptyHeaders: HTMLElement | undefined = $state();
  let isSaving = $state(false);
  let nextRowId = 0;
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  const transportOptions = $derived([
    { id: 'stdio', label: m.plugins_mcp_transport_command() },
    { id: 'streamable_http', label: m.plugins_mcp_transport_streamable_http() },
  ]);
  const headerSourceOptions = $derived([
    { id: 'value', label: m.plugins_mcp_header_source_value() },
    { id: 'env', label: m.plugins_mcp_header_source_env() },
  ]);

  const ITEM_INPUT_CLASS =
    'w-full min-w-0 rounded-control border border-border-subtle bg-surface-input px-3 py-2 text-sm text-input-text outline-none transition-[background-color,border-color,box-shadow,color] duration-[var(--motion-fast)] placeholder:text-input-placeholder hover:border-border-strong focus-visible:border-border-strong focus-visible:ring-1 focus-visible:ring-accent/50';
  const ITEM_MONO_INPUT_CLASS = `${ITEM_INPUT_CLASS} font-mono`;
  const REMOVE_BUTTON_CLASS =
    'flex h-9 w-9 shrink-0 items-center justify-center rounded-control text-text-muted transition-colors duration-[var(--motion-fast)] hover:bg-danger/10 hover:text-danger';
  const EMPTY_STATE_CLASS = 'px-[var(--settings-group-inline-inset)] py-4 text-center';
  const EMPTY_STATE_TEXT_CLASS = 'text-xs text-text-muted';

  let canSave = $derived(
    name.trim() &&
      !name.includes('.') &&
      (transport === 'stdio' ? command.trim() : url.trim()) &&
      !isSaving,
  );

  function reset() {
    name = '';
    transport = 'stdio';
    command = '';
    args = [];
    envVars = [];
    cwd = '';
    url = '';
    bearerTokenEnvVar = '';
    headers = [];
  }

  $effect(() => {
    if (initialConfig) {
      name = initialConfig.name;
      transport = initialConfig.transport;
      if (initialConfig.transport === 'stdio') {
        command = initialConfig.command;
        args = initialConfig.args.map((value: string) => loadedRow(value));
        envVars = Object.entries(initialConfig.env || {}).map(([key, value]) => loadedRow({
          key,
          value: String(value),
        }));
        cwd = initialConfig.cwd ?? '';
        url = '';
        bearerTokenEnvVar = '';
        headers = [];
      } else {
        command = '';
        args = [];
        envVars = [];
        cwd = '';
        url = initialConfig.url;
        bearerTokenEnvVar = initialConfig.bearerTokenEnvVar ?? '';
        headers = [
          ...Object.entries(initialConfig.httpHeaders || {}).map(([key, value]) => loadedRow<HeaderEntry>({
            key,
            value: String(value),
            source: 'value' as const,
          })),
          ...Object.entries(initialConfig.envHttpHeaders || {}).map(([key, value]) => loadedRow<HeaderEntry>({
            key,
            value: String(value),
            source: 'env' as const,
          })),
        ];
      }
    } else {
      reset();
    }
  });

  function loadedRow<T>(value: T): DraftRow<T> {
    return { id: nextRowId++, value, appearance: { type: 'loaded' } };
  }

  function insertedRow<T>(value: T, empty: HTMLElement | undefined): DraftRow<T> {
    // 第一行接替空态，沿用空态高度起步；追加行从零高度展开。
    const startHeight = empty?.getBoundingClientRect().height ?? 0;
    return { id: nextRowId++, value, appearance: { type: 'inserted', startHeight } };
  }

  function expandRow(node: HTMLElement, appearance: RowAppearance) {
    if (reducedMotion.matches || appearance.type === 'loaded') return { duration: 0 };
    const height = node.getBoundingClientRect().height;
    return {
      duration: 150,
      easing: cubicOut,
      css: (t: number, u: number) =>
        `overflow: hidden; height: ${t * height + u * appearance.startHeight}px; opacity: ${t};`,
    };
  }

  function addArg() {
    args.push(insertedRow('', args.length === 0 ? emptyArgs : undefined));
  }

  function removeArg(index: number) {
    args.splice(index, 1);
  }

  function addEnv() {
    envVars.push(insertedRow({ key: '', value: '' }, envVars.length === 0 ? emptyEnv : undefined));
  }

  function removeEnv(index: number) {
    envVars.splice(index, 1);
  }

  function addHeader() {
    headers.push(insertedRow<HeaderEntry>({ key: '', value: '', source: 'value' },
      headers.length === 0 ? emptyHeaders : undefined));
  }

  function removeHeader(index: number) {
    headers.splice(index, 1);
  }

  function entriesToRecord(entries: KeyValueEntry[]) {
    const record: Record<string, string> = {};
    entries.forEach((entry) => {
      if (entry.key.trim()) record[entry.key.trim()] = entry.value;
    });
    return record;
  }

  async function handleSave() {
    if (!canSave) return;
    isSaving = true;
    try {
      if (transport === 'stdio') {
        await onSave({
          transport,
          name,
          command,
          args: args.map((row) => row.value),
          env: entriesToRecord(envVars.map((row) => row.value)),
          cwd: cwd.trim() || undefined,
          enabled: initialConfig?.enabled ?? true,
        });
      } else {
        await onSave({
          transport,
          name,
          url,
          bearerTokenEnvVar: bearerTokenEnvVar.trim() || undefined,
          httpHeaders: entriesToRecord(headers.map((row) => row.value).filter((header) => header.source === 'value')),
          envHttpHeaders: entriesToRecord(headers.map((row) => row.value).filter((header) => header.source === 'env')),
          enabled: initialConfig?.enabled ?? true,
        });
      }
      onClose?.();
    } catch {
      // 调用方负责错误提示；失败时保留表单，允许原地修正或重试。
    } finally {
      isSaving = false;
    }
  }

  export function submissionState(): 'ready' | 'incomplete' | 'saving' {
    return isSaving ? 'saving' : canSave ? 'ready' : 'incomplete';
  }

  export function submit() {
    return handleSave();
  }
</script>

<div class="w-full space-y-6">
  <SettingsGroup>
    <SettingsField
      id="mcp-name"
      label={m.plugins_mcp_server_name()}
      error={name.includes('.') ? m.plugins_mcp_name_no_dots() : undefined}
    >
      <SettingsInput
        id="mcp-name"
        value={name}
        placeholder={m.plugins_mcp_server_name_placeholder()}
        onInput={(value: string) => (name = value)}
      />
    </SettingsField>

    <SettingsField id="mcp-transport" label={m.plugins_mcp_transport()} group>
      <SettingsSegmented
        id="mcp-transport"
        options={transportOptions}
        value={transport}
        onSelect={(value: string) => (transport = value as Transport)}
      />
    </SettingsField>
  </SettingsGroup>

  {#if transport === 'stdio'}
    <SettingsGroup>
      <SettingsField id="mcp-command" label={m.plugins_mcp_command()}>
        <SettingsInput
          id="mcp-command"
          value={command}
          placeholder={m.plugins_mcp_command_placeholder()}
          mono
          onInput={(value: string) => (command = value)}
        />
      </SettingsField>

      <SettingsField id="mcp-cwd" label={m.plugins_mcp_working_directory()}>
        <SettingsInput
          id="mcp-cwd"
          value={cwd}
          placeholder={m.plugins_mcp_working_directory_placeholder()}
          mono
          onInput={(value: string) => (cwd = value)}
        />
      </SettingsField>
    </SettingsGroup>

    <SettingsGroup title={m.plugins_mcp_arguments()}>
      {#snippet action()}
        <button
          class={APP_ICON_CONTROL_CLASS}
          onclick={addArg}
          title={m.plugins_mcp_add_argument()}
          aria-label={m.plugins_mcp_add_argument()}
          type="button"
        >
          <Plus size={17} />
        </button>
      {/snippet}

      {#if args.length === 0}
        <div class={EMPTY_STATE_CLASS} bind:this={emptyArgs}>
          <p class={EMPTY_STATE_TEXT_CLASS}>{m.plugins_mcp_no_arguments()}</p>
        </div>
      {/if}
      {#each args as row, i (row.id)}
        <div in:expandRow={row.appearance}>
          <div class="flex items-center gap-2 px-[var(--settings-group-inline-inset)] py-2.5">
            <input
              use:systemTextInput
              bind:value={row.value}
              placeholder={m.plugins_mcp_argument_placeholder()}
              class="flex-1 {ITEM_INPUT_CLASS}"
              aria-label={m.plugins_mcp_argument_label({ index: i + 1 })}
            />
            <button
              class={REMOVE_BUTTON_CLASS}
              onclick={() => removeArg(i)}
              type="button"
              aria-label={m.plugins_mcp_remove_argument()}
            >
              <Trash2 size={17} />
            </button>
          </div>
        </div>
      {/each}
    </SettingsGroup>

    <SettingsGroup title={m.plugins_mcp_environment_variables()}>
      {#snippet action()}
        <button
          class={APP_ICON_CONTROL_CLASS}
          onclick={addEnv}
          title={m.plugins_mcp_add_env_var()}
          aria-label={m.plugins_mcp_add_env_var()}
          type="button"
        >
          <Plus size={17} />
        </button>
      {/snippet}

      {#if envVars.length === 0}
        <div class={EMPTY_STATE_CLASS} bind:this={emptyEnv}>
          <p class={EMPTY_STATE_TEXT_CLASS}>{m.plugins_mcp_no_env_vars()}</p>
        </div>
      {/if}
      {#each envVars as row, i (row.id)}
        {@const env = row.value}
        <div in:expandRow={row.appearance}>
          <div
            class="flex flex-col gap-2 px-[var(--settings-group-inline-inset)] py-2.5 sm:flex-row sm:items-center"
          >
            <div class="flex min-w-0 items-center gap-2 sm:w-[38%] sm:shrink-0">
              <input
                use:systemTextInput
                bind:value={env.key}
                placeholder={m.plugins_mcp_env_key_placeholder()}
                class={ITEM_MONO_INPUT_CLASS}
                aria-label={m.plugins_mcp_env_key()}
              />
              <button
                class="{REMOVE_BUTTON_CLASS} sm:hidden"
                onclick={() => removeEnv(i)}
                type="button"
                aria-label={m.plugins_mcp_remove_env_var()}
              >
                <Trash2 size={17} />
              </button>
            </div>
            <input
              use:systemTextInput
              bind:value={env.value}
              placeholder={m.plugins_mcp_env_value_placeholder()}
              class="sm:flex-1 {ITEM_MONO_INPUT_CLASS}"
              aria-label={m.plugins_mcp_env_value()}
            />
            <button
              class="hidden {REMOVE_BUTTON_CLASS} sm:flex"
              onclick={() => removeEnv(i)}
              type="button"
              aria-label={m.plugins_mcp_remove_env_var()}
            >
              <Trash2 size={17} />
            </button>
          </div>
        </div>
      {/each}
    </SettingsGroup>
  {:else}
    <SettingsGroup>
      <SettingsField id="mcp-url" label={m.plugins_mcp_url()}>
        <SettingsInput
          id="mcp-url"
          value={url}
          placeholder={m.plugins_mcp_url_placeholder()}
          mono
          onInput={(value: string) => (url = value)}
        />
      </SettingsField>

      <SettingsField id="mcp-bearer-token-env" label={m.plugins_mcp_bearer_token_env_var()}>
        <SettingsInput
          id="mcp-bearer-token-env"
          value={bearerTokenEnvVar}
          placeholder={m.plugins_mcp_bearer_token_env_var_placeholder()}
          mono
          onInput={(value: string) => (bearerTokenEnvVar = value)}
        />
      </SettingsField>
    </SettingsGroup>

    <SettingsGroup title={m.plugins_mcp_headers()}>
      {#snippet action()}
        <button
          class={APP_ICON_CONTROL_CLASS}
          onclick={addHeader}
          title={m.plugins_mcp_add_header()}
          aria-label={m.plugins_mcp_add_header()}
          type="button"
        >
          <Plus size={17} />
        </button>
      {/snippet}

      {#if headers.length === 0}
        <div class={EMPTY_STATE_CLASS} bind:this={emptyHeaders}>
          <p class={EMPTY_STATE_TEXT_CLASS}>{m.plugins_mcp_no_headers()}</p>
        </div>
      {/if}
      {#each headers as row, i (row.id)}
        {@const header = row.value}
        <div in:expandRow={row.appearance}>
          <div class="flex flex-col gap-2 px-[var(--settings-group-inline-inset)] py-2.5">
            <div class="flex items-center gap-2">
              <input
                use:systemTextInput
                bind:value={header.key}
                placeholder={m.plugins_mcp_header_name()}
                class="flex-1 {ITEM_MONO_INPUT_CLASS}"
                aria-label={m.plugins_mcp_header_name()}
              />
              <button
                class={REMOVE_BUTTON_CLASS}
                onclick={() => removeHeader(i)}
                type="button"
                aria-label={m.plugins_mcp_remove_header()}
              >
                <Trash2 size={17} />
              </button>
            </div>
            <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div class="sm:w-40 sm:shrink-0">
                <SettingsSegmented
                  id="mcp-header-source-{i}"
                  ariaLabel={m.plugins_mcp_header_name()}
                  options={headerSourceOptions}
                  value={header.source}
                  onSelect={(value: string) => (header.source = value as HeaderSource)}
                />
              </div>
              <input
                use:systemTextInput
                bind:value={header.value}
                placeholder={header.source === 'env'
                  ? m.plugins_mcp_header_env_placeholder()
                  : m.plugins_mcp_header_value_placeholder()}
                class="sm:flex-1 {ITEM_MONO_INPUT_CLASS}"
                aria-label={m.plugins_mcp_header_value()}
              />
            </div>
          </div>
        </div>
      {/each}
    </SettingsGroup>
  {/if}

  {#if submitPlacement === 'inline'}
    <div class="pt-1">
    <FormActions
      onclick={handleSave}
      disabled={!canSave}
      secondary={onClose ? { label: m.common_cancel(), onclick: onClose } : undefined}
    >
      <Save size={16} />
      {isSaving
        ? m.plugins_mcp_saving()
        : submitLabel ?? (initialConfig ? m.plugins_mcp_save_server() : m.plugins_connect_server())}
    </FormActions>
    </div>
  {/if}
</div>
