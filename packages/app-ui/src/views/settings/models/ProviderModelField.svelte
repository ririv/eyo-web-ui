<script lang="ts">
  import { getContext, onDestroy, untrack } from 'svelte';
  import { slide } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import type { ModelProvider, RegisteredModel } from '$lib/settings/providers';
  import { providerCatalogsFor, providerCatalogTarget } from '$lib/settings/providerModelCatalogs';
  import {
    inventoryRowGroups,
    inventoryRows,
    type InventoryRow,
    type ModelInventory,
    type UserModelRow,
  } from '$lib/settings/modelInventory';
  import { Switch, useMediaQuery } from '@ririv/shared-kit-svelte';
  import { settings, type ProviderModelSelection } from '$lib/stores/settings.svelte';
  import { dialogStore } from '$lib/stores/dialogStore.svelte';
  import ModelCatalogStatus from '$lib/components/controls/ModelCatalogStatus.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import {
    APP_BLOCK_BUTTON_PRIMARY_CLASS,
    APP_BLOCK_BUTTON_SECONDARY_CLASS,
  } from '$lib/styles/appControls';
  import SettingsField from '../components/SettingsField.svelte';
  import SettingsListAddButton from '../components/SettingsListAddButton.svelte';
  import SettingsListManagementToggle from '../components/SettingsListManagementToggle.svelte';
  import { useSettingsListManagement } from '../components/settingsListManagement.svelte';
  import SettingsInput from '../components/SettingsInput.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';
  import ModelOrderList from './ModelOrderList.svelte';

  let { provider, value, disabled, inventory, onSave } = $props<{
    provider: ModelProvider;
    value: string;
    disabled: boolean;
    inventory: ModelInventory;
    onSave: (models: ProviderModelSelection) => Promise<boolean>;
  }>();

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const management = useSettingsListManagement((enter) => {
    void changeEditor(() => {
      if (management.mode === 'wide') return;
      closeEditor();
      enter();
    });
  });
  const editingLocked = $derived(management.mode === 'manage');
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const catalogs = providerCatalogsFor(bridge);
  const target = $derived.by(() => {
    const env = settings.committedProviderEnvironment(bridge);
    return env ? providerCatalogTarget(provider, env) : null;
  });
  const catalog = $derived(target ? catalogs.read(target) : undefined);
  const catalogModels: RegisteredModel[] | null = $derived(
    provider.modelCatalog.type === 'registered'
      ? provider.modelCatalog.models
      : catalog && 'models' in catalog
        ? catalog.models.map(({ model, displayName }) => ({ id: model, name: displayName }))
        : null,
  );
  let opened = false;
  type ModelDraft = { id: string; name: string; error: 'required' | 'duplicate' | null };
  let editor = $state<
    | { type: 'closed' }
    | ({ type: 'adding' } & ModelDraft)
    | ({ type: 'editing'; originalId: string } & ModelDraft)
    | { type: 'managed'; id: string; name: string; source: 'catalog' | 'configured' }
  >({ type: 'closed' });
  let editWrite = $state.raw<Promise<boolean> | null>(null);
  // 同 ID 的服务条目和手动条目是两行；选中态必须区分来源。
  const editingRow = $derived(
    editor.type === 'editing'
      ? { id: editor.originalId, source: 'manual' as const }
      : editor.type === 'managed'
        ? { id: editor.id, source: editor.source }
        : null,
  );
  // 只有成功读取过目录，才能判断已配置的模型是否不在目录里。
  const rows = $derived(inventoryRowGroups(catalogModels ?? [], inventory, catalogModels ? value : ''));
  const showManagementToggle = $derived(
    management.mode !== 'wide' && (rows.length > 0 || editingLocked),
  );
  const pending = $derived.by(() => {
    if (editor.type === 'closed' || editor.type === 'managed') return false;
    if (editor.type === 'adding') return Boolean(editor.id.trim() || editor.name.trim());
    const { originalId, id, name } = editor;
    const original = inventory.manual.find((model: RegisteredModel) => model.id === originalId);
    return id.trim() !== originalId || (name.trim() || id.trim()) !== original?.name;
  });
  $effect(() => settings.setPendingModelDraft(pending));
  onDestroy(() => settings.setPendingModelDraft(false));
  function modelIdError(error: ModelDraft['error']) {
    if (error === 'required') return m.settings_models_add_required();
    if (error === 'duplicate') return m.settings_models_duplicate();
  }
  async function remove(model: UserModelRow) {
    if (disabled) return;
    const next: ModelInventory = {
      ...inventory,
      manual: model.source === 'manual'
        ? inventory.manual.filter((item: RegisteredModel) => item.id !== model.id)
        : inventory.manual,
    };
    const remains = inventoryRows(catalogModels ?? [], next).some((row) => row.id === model.id);
    if (!remains) next.order = inventory.order.filter((id: string) => id !== model.id);
    const saved = await onSave({
      modelId: !remains && value === model.id ? '' : value,
      modelInventory: next,
    });
    if (saved && !remains) settings.setModelChoiceEnabled(provider.id, model.id, true);
    if (saved && editor.type === 'editing' && editor.originalId === model.id) closeEditor();
  }

  function validateId(id: string, originalId: string | null): ModelDraft['error'] {
    if (!id) return 'required';
    if (id !== originalId && inventory.manual.some((model: RegisteredModel) => model.id === id))
      return 'duplicate';
    return null;
  }

  function editedModels(): ProviderModelSelection | null {
    if (editor.type !== 'adding' && editor.type !== 'editing') return null;
    const id = editor.id.trim();
    const originalId = editor.type === 'editing' ? editor.originalId : null;
    const error = validateId(id, originalId);
    if (error) {
      editor = { ...editor, error };
      return null;
    }
    const name = editor.name.trim() || id;
    const oldServiceRemains = catalogModels?.some((model) => model.id === originalId);
    const moveOrder = originalId !== null && originalId !== id && !oldServiceRemains;
    const order = [...new Set([...inventory.order, ...rows.map((row) => row.id)])];
    // 只有手动条目独占旧 ID 时，编辑 ID 才迁走它的顺序和默认标记。
    let reordered = order;
    if (moveOrder) {
      reordered = order.includes(id)
        ? order.filter((item) => item !== originalId)
        : order.map((item) => (item === originalId ? id : item));
    }
    return {
      modelId: moveOrder && value === originalId ? id : value,
      modelInventory: {
        ...inventory,
        manual: originalId === null
          ? [...inventory.manual, { id, name }]
          : inventory.manual.map((model: RegisteredModel) =>
            model.id === originalId ? { id, name } : model,
          ),
        order: [...new Set([...reordered, id])],
      },
    };
  }

  async function addModel() {
    if (disabled || editor.type !== 'adding') return;
    const next = editedModels();
    if (next && await onSave(next)) closeEditor();
  }

  async function writeEdit(next: ProviderModelSelection, onSaved?: () => void) {
    const write = onSave(next).then((saved: boolean) => {
      if (saved) onSaved?.();
      return saved;
    });
    editWrite = write;
    try {
      return await write;
    } finally {
      editWrite = null;
    }
  }

  async function commitManualEdit() {
    while (editWrite) if (!await editWrite) return;
    if (disabled || editor.type !== 'editing' || !pending) return;
    const next = editedModels();
    if (!next) return;
    const id = editor.id.trim();
    await writeEdit(next, () => {
      // 改 ID 后仍编辑同一条模型；不覆盖等待保存时新输入的内容。
      if (editor.type === 'editing') editor = { ...editor, originalId: id };
    });
  }

  function closeEditor() {
    editor = { type: 'closed' };
    settings.setPendingModelDraft(false);
  }

  async function changeEditor(open: () => void) {
    // 点击模型行可能紧跟输入框失焦；等已启动的保存结束再折叠或切换。
    while (editWrite) if (!await editWrite) return;
    if (disabled) return;
    if (!pending) {
      open();
      return;
    }
    if (editor.type === 'editing') {
      editor = { ...editor, error: validateId(editor.id.trim(), editor.originalId) };
      return;
    }
    dialogStore.confirm({
      title: m.settings_models_unsaved_title(),
      message: m.settings_models_unsaved_model_desc(),
      confirmText: m.settings_models_discard(),
      cancelText: m.common_cancel(),
      onConfirm: open,
    });
  }

  function openModelEditor() {
    if (editingLocked) return;
    changeEditor(() => {
      if (!editingLocked) editor = { type: 'adding', id: '', name: '', error: null };
    });
  }

  function openModelEdit(model: InventoryRow) {
    if (editingLocked) return;
    const sameRow = editingRow?.id === model.id && editingRow.source === model.source;
    changeEditor(() => {
      if (editingLocked) return;
      if (sameRow) closeEditor();
      else editor = model.source === 'manual'
        ? {
          type: 'editing',
          originalId: model.id,
          id: model.id,
          name: model.name === model.id ? '' : model.name,
          error: null,
        }
        : { type: 'managed', id: model.id, name: model.name, source: model.source };
    });
  }

  const alreadyDefault = $derived(editingRow !== null && editingRow.id === value);
  async function changeDefault(checked: boolean) {
    if (!checked) return;
    while (editWrite) if (!await editWrite) return;
    if (disabled || !editingRow || alreadyDefault) return;
    await writeEdit({ modelId: editingRow.id, modelInventory: inventory });
  }

  $effect(() => {
    const connection = target;
    // 重开详情时后台刷新；保存排序和手动清单只复用同一连接的目录。
    if (connection) untrack(() => void catalogs.request(connection, opened ? 'reuse' : 'refresh'));
    opened = true;
  });
</script>

{#snippet modelFields(prefix: string, draft: Exclude<typeof editor, { type: 'closed' }>)}
  <SettingsField
    id="{prefix}-name"
    label={draft.type === 'managed' ? m.settings_models_managed_name() : m.settings_models_display_name()}
  >
    <SettingsInput
      id="{prefix}-name"
      value={draft.name}
      disabled={draft.type === 'managed' || (disabled && (draft.type !== 'editing' || !editWrite))}
      onCommit={draft.type === 'editing' ? commitManualEdit : undefined}
      onConfirm={draft.type === 'editing' ? commitManualEdit : undefined}
      onInput={(name) => {
        if (editor.type === 'adding' || editor.type === 'editing') editor = { ...editor, name };
      }}
    />
  </SettingsField>
  <SettingsField
    id="{prefix}-id"
    label={m.settings_models_model_id()}
    error={draft.type === 'managed' ? undefined : modelIdError(draft.error)}
  >
    <SettingsInput
      id="{prefix}-id"
      value={draft.id}
      disabled={draft.type === 'managed' || (disabled && (draft.type !== 'editing' || !editWrite))}
      onCommit={draft.type === 'editing' ? commitManualEdit : undefined}
      onConfirm={draft.type === 'editing' ? commitManualEdit : undefined}
      mono
      onInput={(id) => {
        if (editor.type === 'adding' || editor.type === 'editing') editor = { ...editor, id, error: null };
      }}
    />
  </SettingsField>
{/snippet}

{#snippet addActions()}
  <div class="grid grid-cols-2 gap-2">
    <button
      type="button"
      class={APP_BLOCK_BUTTON_PRIMARY_CLASS}
      {disabled}
      onclick={addModel}>{m.settings_models_add_model()}</button
    >
    <button
      type="button"
      class={APP_BLOCK_BUTTON_SECONDARY_CLASS}
      {disabled}
      onclick={closeEditor}>{m.common_cancel()}</button
    >
  </div>
{/snippet}

{#snippet modelActions()}
  <div class="flex items-center gap-1">
    {#if target}
      {@const connection = target}
      <ModelCatalogStatus
        state={catalog}
        retryControl={{ type: 'text', label: m.settings_models_catalog_retry() }}
        failureMessage={m.settings_models_catalog_unavailable()}
        loadingMessage={m.settings_models_loading_catalog()}
        onRetry={() => void catalogs.request(connection, 'refresh')}
      />
    {/if}
    {#if showManagementToggle}
      <SettingsListManagementToggle
        active={editingLocked}
        disabled={disabled && !editingLocked}
        onclick={management.toggle}
      />
    {/if}
  </div>
{/snippet}

<SettingsField
  id="settings-model-choice"
  label={m.settings_models_modelname()}
  group
  action={target || showManagementToggle ? modelActions : undefined}
>
  <ModelOrderList
    {rows}
    {value}
    {editingRow}
    {disabled}
    {editingLocked}
    onEdit={openModelEdit}
    management={management.mode !== 'browse'
      ? {
          type: 'visible',
          isEnabled: (id) => settings.isModelChoiceEnabled(provider.id, id),
          onEnabledChange: (id, enabled) => settings.setModelChoiceEnabled(provider.id, id, enabled),
          onRemove: remove,
          onReorder: (order) => void onSave({ modelId: value, modelInventory: { ...inventory, order } }),
        }
      : { type: 'hidden' }}
  >
    {#snippet editDetails(model: InventoryRow, id: string)}
      {#if (editor.type === 'editing' || editor.type === 'managed') &&
        editingRow?.id === model.id && editingRow.source === model.source}
        <div
          {id}
          role="group"
          aria-label={m.settings_models_edit_model()}
          class="px-3 pb-2.5 [--settings-group-inline-inset:0px]"
          transition:slide={{ duration: reducedMotion.matches ? 0 : 150, easing: cubicOut }}
        >
          <div class="border-t border-border-subtle">
            {@render modelFields(id, editor)}
            <SettingsRow title={m.settings_models_set_default()}>
              {#snippet trailing()}
                <Switch
                  label={m.settings_models_set_default()}
                  bind:checked={() => alreadyDefault, changeDefault}
                  disabled={alreadyDefault || (disabled && !editWrite)}
                />
              {/snippet}
            </SettingsRow>
          </div>
        </div>
      {/if}
    {/snippet}
  </ModelOrderList>
  <SettingsListAddButton
    label={m.settings_models_add_model()}
    placement="outside"
    disabled={disabled || editingLocked || editor.type === 'adding'}
    onclick={openModelEditor}
  />
  {#if editor.type === 'adding'}
    <div
      class="scroll-mb-2 space-y-2 overflow-hidden [--settings-group-inline-inset:0px]"
      role="group"
      aria-label={m.settings_models_add_model()}
      transition:slide={{ duration: reducedMotion.matches ? 0 : 150, easing: cubicOut }}
      onintroend={(event) => {
        if (editor.type !== 'adding') return;
        // 展开后再按完整高度滚动，避免只露出第一行；不主动聚焦或唤起键盘。
        event.currentTarget.scrollIntoView({
          block: 'nearest',
          inline: 'nearest',
          behavior: reducedMotion.matches ? 'instant' : 'smooth',
        });
      }}
    >
      {@render modelFields('settings-model', editor)}
      {@render addActions()}
    </div>
  {/if}
</SettingsField>
