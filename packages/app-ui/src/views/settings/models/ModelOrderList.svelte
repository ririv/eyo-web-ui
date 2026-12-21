<script lang="ts">
  import { ChevronDown } from '@lucide/svelte';
  import type { Snippet } from 'svelte';
  import { fade } from 'svelte/transition';
  import { AppListRow, Badge, NEUTRAL_PILL_BADGE_CLASS, Switch, useMediaQuery } from '@ririv/shared-kit-svelte';
  import type { InventoryRow, InventoryRowGroup, UserModelRow } from '$lib/settings/modelInventory';
  import * as m from '$lib/paraglide/messages.js';
  import ReorderableSettingsList from '../components/ReorderableSettingsList.svelte';
  import SettingsListRemoveButton from '../components/SettingsListRemoveButton.svelte';

  type Management =
    | { type: 'hidden' }
    | {
        type: 'visible';
        isEnabled: (id: string) => boolean;
        onEnabledChange: (id: string, enabled: boolean) => void;
        onRemove: (row: UserModelRow) => void;
        onReorder: (ids: string[]) => void;
      };

  let { rows, value, editingRow = null, editDetails, disabled, editingLocked = false, onEdit, management } = $props<{
    rows: InventoryRowGroup[];
    value: string;
    editingRow?: Pick<InventoryRow, 'id' | 'source'> | null;
    editDetails?: Snippet<[InventoryRow, string]>;
    disabled: boolean;
    editingLocked?: boolean;
    onEdit: (model: InventoryRow) => void;
    management: Management;
  }>();
  const detailsPrefix = $props.id();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const duration = $derived(reducedMotion.matches ? 0 : 150);
</script>

{#snippet modelRow(model: InventoryRow, row: { type: 'primary'; handle: Snippet } | { type: 'duplicate' })}
  {@const isDefault = row.type === 'primary' && value === model.id}
  {@const isEditing = editingRow?.id === model.id && editingRow.source === model.source}
  {@const detailsId = `${detailsPrefix}-${model.source}-${encodeURIComponent(model.id)}`}
  {@const controls = management}
  <div
    class="app-form-list rounded-list-row motion-safe:transition-colors motion-safe:duration-150"
    class:bg-surface-selected={isEditing}
  >
    <AppListRow class="app-list-row">
      <span
        class="model-row-layout"
        data-model-management={controls.type === 'visible' ? '' : undefined}
        data-model-edit-locked={editingLocked ? '' : undefined}
      >
        <span class="col-start-1 row-start-1 min-w-0 overflow-clip" inert={controls.type !== 'visible'}>
          {#if controls.type === 'visible' && row.type === 'primary'}
            <span class="block w-8" transition:fade={{ duration }}>
              {@render row.handle()}
            </span>
          {/if}
        </span>
        <button
          type="button"
          data-model-edit
          disabled={editingLocked}
          aria-current={isDefault ? 'true' : undefined}
          aria-expanded={isEditing}
          aria-controls={isEditing && editDetails ? detailsId : undefined}
          class="model-row-label relative col-start-2 col-end-[-1] row-start-1 min-w-0 rounded-control text-left focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
          class:text-text-primary={isEditing}
          onclick={() => onEdit(model)}
        >
          <span class="min-w-0 flex-1">
            <span class="flex min-w-0 items-center gap-1.5">
              <span class="truncate">{model.name}</span>
              {#if isDefault}
                <Badge class={NEUTRAL_PILL_BADGE_CLASS}
                  >{m.model_selector_default()}</Badge>
              {/if}
              {#if row.type === 'duplicate'}
                <Badge class={NEUTRAL_PILL_BADGE_CLASS}
                  >{m.settings_models_duplicate_badge()}</Badge>
              {/if}
            </span>
            <span class="block text-xs text-text-muted"
              >{model.source === 'catalog'
                ? m.settings_models_source_service()
                : model.source === 'manual'
                  ? m.settings_models_source_manual()
                  : m.settings_models_source_configured()}</span
            >
          </span>
          <span
            class="pointer-events-none absolute inset-y-0 right-0 flex items-center text-text-muted motion-safe:transition-opacity"
            class:opacity-0={editingLocked}
            aria-hidden="true"
          >
            <ChevronDown
              size={14}
              class="motion-safe:transition-transform {isEditing ? 'rotate-180' : ''}"
            />
          </span>
        </button>
        <span class="z-10 col-start-3 row-start-1 min-w-0 overflow-clip" inert={controls.type !== 'visible'}>
          {#if controls.type === 'visible'}
            <span class="grid w-max grid-cols-[2rem_2.25rem] items-center gap-1" transition:fade={{ duration }}>
              {#if model.source !== 'catalog'}
                {@const userModel = model}
                <SettingsListRemoveButton
                  title={m.settings_models_remove_named({ name: userModel.name })}
                  message={m.settings_models_remove_model_confirm({ name: userModel.name })}
                  {disabled}
                  onRemove={() => controls.onRemove(userModel)}
                />
              {/if}
              {#if row.type === 'primary'}
                <Switch
                  class="col-start-2 row-start-1"
                  label={m.settings_models_model_enabled({ name: model.name })}
                  checked={controls.isEnabled(model.id)}
                  onChange={(enabled: boolean) => controls.onEnabledChange(model.id, enabled)}
                  {disabled}
                />
              {/if}
            </span>
          {/if}
        </span>
      </span>
    </AppListRow>
    {@render editDetails?.(model, detailsId)}
  </div>
{/snippet}

<ReorderableSettingsList
  {rows}
  label={m.settings_models_modelname()}
  disabled={disabled || management.type === 'hidden'}
  onReorder={(ids) => {
    if (management.type === 'visible') management.onReorder(ids);
  }}
>
  {#snippet row(group: InventoryRowGroup, handle)}
    {@render modelRow(group.primary, { type: 'primary', handle })}
    {#if group.duplicateManual}
      {@render modelRow(group.duplicateManual, { type: 'duplicate' })}
    {/if}
  {/snippet}
</ReorderableSettingsList>

<style>
  .model-row-layout {
    --model-sort-width: 0px;
    --model-actions-width: 0px;
    --model-disclosure-width: 22px;
    display: grid;
    min-width: 0;
    grid-template-columns:
      var(--model-sort-width) minmax(0, 1fr)
      var(--model-actions-width) var(--model-disclosure-width);
    align-items: center;
  }

  [data-model-management] {
    --model-sort-width: 38px;
    --model-actions-width: 80px;
  }

  [data-model-edit-locked] {
    --model-disclosure-width: 0px;
  }

  /* 固定列定义，只过渡宽度，保持行的高度和展开边界。 */
  .model-row-label {
    padding-inline-end: calc(var(--model-actions-width) + var(--model-disclosure-width));
  }

  @media (prefers-reduced-motion: no-preference) {
    .model-row-layout {
      transition: grid-template-columns 150ms ease-out;
    }
    .model-row-label {
      transition: padding-inline-end 150ms ease-out;
    }
  }
</style>
