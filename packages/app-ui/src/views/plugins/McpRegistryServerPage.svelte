<script lang="ts">
  import { untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { slide } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { ChevronDown, ExternalLink, Link, Plus } from '@lucide/svelte';
  import McpEditor from '$lib/components/settings/McpEditor.svelte';
  import SettingsField from '../settings/components/SettingsField.svelte';
  import SettingsGroup from '../settings/components/SettingsGroup.svelte';
  import SettingsInput from '../settings/components/SettingsInput.svelte';
  import SettingsSegmented from '../settings/components/SettingsSegmented.svelte';
  import {
    mcpRegistryBuildConfig,
    mcpRegistryConfigName,
    mcpRegistryInitialValues,
    mcpRegistryMissingInputs,
    type McpRegistryConnection,
    type McpRegistryServer,
    type McpRegistryValues,
  } from '$lib/plugins/mcpRegistry';
  import type { McpConfig } from '$lib/plugins/mcpServerConfig';
  import { APP_DETAIL_PRIMARY_ACTION_CLASS, type AppPageContentWidth } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';
  import McpRegistryIcon from './McpRegistryIcon.svelte';
  import PluginDetailHeader from './PluginDetailHeader.svelte';
  import PluginPageScroll from './PluginPageScroll.svelte';

  let { server, configs, width, onSave }: {
    server: McpRegistryServer;
    configs: Record<string, McpConfig>;
    width: AppPageContentWidth;
    onSave: (config: McpConfig) => Promise<void>;
  } = $props();

  // 名称只在进入页面时生成一次，避免保存后配置列表刷新导致名称变化。
  const configName = untrack(() => mcpRegistryConfigName(server, Object.keys(configs)));
  let selectedIndex = $state(0);
  let values = $state<McpRegistryValues>({});
  // 展开后由完整编辑器接管，内容取展开时已填写的值。
  let customConfig = $state<McpConfig | null>(null);
  let editor = $state<ReturnType<typeof McpEditor>>();
  let saving = $state(false);
  let error = $state<string | null>(null);

  const expandMotion = $derived({ duration: prefersReducedMotion.current ? 0 : 200, easing: cubicOut });
  const connection = $derived(server.connections[selectedIndex]);
  // 可选项（如令牌）放进完整配置；远程服务优先走浏览器授权。
  const requiredInputs = $derived(connection ? connection.inputs.filter((entry) => entry.required) : []);
  const submitLabel = $derived(connection?.type === 'remote' ? m.plugins_mcp_registry_connect() : m.plugins_mcp_registry_add());
  const missing = $derived(connection ? mcpRegistryMissingInputs(connection, values) : []);
  const submitting = $derived(customConfig ? editor?.submissionState() === 'saving' : saving);
  const canSubmit = $derived(!saving && (customConfig ? editor?.submissionState() === 'ready' : missing.length === 0));
  const preview = $derived(connection ? previewText(connection, values) : '');
  const links = $derived([
    server.websiteUrl ? { label: m.plugins_mcp_registry_website(), href: server.websiteUrl } : null,
    server.repositoryUrl ? { label: m.plugins_mcp_registry_repository(), href: server.repositoryUrl } : null,
  ].filter((link) => link !== null));

  $effect.pre(() => {
    if (connection) values = mcpRegistryInitialValues(connection);
  });

  function connectionLabel(entry: McpRegistryConnection) {
    if (entry.type === 'remote') return m.plugins_mcp_registry_connection_remote();
    return { npm: 'npm', pypi: 'PyPI', oci: 'Docker' }[entry.registryType];
  }

  /** 预览实际写入的连接，密钥只显示占位。 */
  function previewText(entry: McpRegistryConnection, current: McpRegistryValues) {
    const masked = Object.fromEntries(entry.inputs.map(({ key, secret }) => [
      key, secret && current[key]?.trim() ? '••••' : current[key] ?? '',
    ]));
    const config = mcpRegistryBuildConfig(entry, configName, masked);
    return config.transport === 'stdio' ? [config.command, ...config.args].join(' ') : config.url;
  }

  async function add() {
    if (!connection || missing.length > 0 || saving) return;
    saving = true;
    error = null;
    try {
      await onSave(mcpRegistryBuildConfig(connection, configName, values));
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      saving = false;
    }
  }

  function submit() {
    if (!canSubmit) return;
    if (customConfig) void editor?.submit();
    else void add();
  }
</script>

{#snippet top()}
  <PluginDetailHeader title={server.title}>
    {#snippet leading()}<McpRegistryIcon src={server.iconUrl} size={32} fallbackSize={24} />{/snippet}
    {#snippet actions()}
      {#if connection}
        <button type="button" class={APP_DETAIL_PRIMARY_ACTION_CLASS} disabled={!canSubmit} onclick={submit}>
          {#if connection.type === 'remote'}<Link size={16} aria-hidden="true" />{:else}<Plus size={16} aria-hidden="true" />{/if}
          {submitting ? m.plugins_mcp_saving() : submitLabel}
        </button>
      {/if}
    {/snippet}
    {#snippet feedback()}
      {#if error}<p class="selectable-content break-words text-xs text-danger" role="alert">{error}</p>{/if}
    {/snippet}
  </PluginDetailHeader>
{/snippet}

<article class="flex min-h-0 min-w-0 flex-1 flex-col" aria-label={server.title}>
  <PluginPageScroll label={server.title} {width} {top}>
  <div class="space-y-6">
    <div class="min-w-0">
      <p class="selectable-content break-all font-mono text-xs text-text-muted">{server.name}</p>
      {#if server.description}
        <p class="selectable-content mt-2 break-words whitespace-pre-wrap text-sm text-text-secondary">{server.description}</p>
      {/if}
      {#if links.length > 0}
        <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {#each links as link (link.href)}
            <a href={link.href} target="_blank" rel="noreferrer noopener"
              class="inline-flex items-center gap-1 text-text-secondary hover:text-text-primary">
              {link.label}<ExternalLink size={12} aria-hidden="true" />
            </a>
          {/each}
        </div>
      {/if}
    </div>

  {#if !connection}
    <p class="text-sm text-text-muted">{m.plugins_mcp_registry_unsupported()}</p>
  {:else}
    {#if server.connections.length > 1}
      <SettingsSegmented
        id="mcp-registry-connection"
        ariaLabel={m.plugins_mcp_registry_connection()}
        options={server.connections.map((entry, index) => ({ id: String(index), label: connectionLabel(entry) }))}
        value={String(selectedIndex)}
        onSelect={(value: string) => {
          selectedIndex = Number(value);
          customConfig = null;
        }}
      />
    {/if}

    <!-- 预览区固定在上方，展开/收起只替换下方内容，避免布局跳动。 -->
    <div class="space-y-2">
      <div class="flex min-h-6 items-center justify-between gap-3">
        <span class="text-xs text-text-muted">
          {customConfig ? m.plugins_mcp_registry_full_config()
            : connection.type === 'remote' ? m.plugins_mcp_registry_preview_remote() : m.plugins_mcp_registry_preview_command()}
        </span>
        <button
          type="button"
          class="inline-flex shrink-0 items-center gap-1 rounded-control text-xs font-medium text-accent hover:text-accent-hover"
          aria-expanded={customConfig !== null}
          onclick={() => (customConfig = customConfig ? null : mcpRegistryBuildConfig(connection, configName, values))}
        >
          {customConfig ? m.plugins_mcp_registry_collapse_config() : m.plugins_mcp_registry_edit_config()}
          <ChevronDown size={14} aria-hidden="true"
            class="transition-transform duration-[var(--motion-fast)] {customConfig ? 'rotate-180' : ''}" />
        </button>
      </div>
      {#if !customConfig}
        <div class="rounded-control bg-surface-hover px-3 py-2.5 font-mono text-xs break-all text-text-secondary"
          transition:slide={expandMotion}>{preview}</div>
      {/if}
    </div>

    {#if customConfig}
      <div class="flow-root" transition:slide={expandMotion}>
        <McpEditor
          bind:this={editor}
          initialConfig={customConfig}
          submitPlacement="external"
          {onSave}
        />
      </div>
    {:else if requiredInputs.length > 0}
      <div class="flow-root space-y-6" transition:slide={expandMotion}>
        <SettingsGroup>
          {#each requiredInputs as entry (entry.key)}
            <SettingsField id="mcp-registry-input-{entry.key}" label={entry.key}>
              {#snippet description()}{entry.description ?? ''}{/snippet}
              <SettingsInput
                id="mcp-registry-input-{entry.key}"
                type={entry.secret ? 'password' : 'text'}
                value={values[entry.key] ?? ''}
                placeholder={entry.choices.join(' / ')}
                onInput={(value) => (values[entry.key] = value)}
                onConfirm={add}
              />
            </SettingsField>
          {/each}
        </SettingsGroup>
      </div>
    {/if}
  {/if}
  </div>
  </PluginPageScroll>
</article>
