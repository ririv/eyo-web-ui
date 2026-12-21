<script lang="ts">
  import { ArrowUpToLine, Monitor, Moon, Sun } from '@lucide/svelte';
  import { Switch } from '@ririv/shared-kit-svelte';
  import { parseSchemePreference, type ThemeDefinition } from '@ririv/theme-runtime';
  import * as m from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime.js';
  import { settings } from '$lib/stores/settings.svelte';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';
  import SettingsSegmented from '../components/SettingsSegmented.svelte';
  import ReorderableSettingsList from '../components/ReorderableSettingsList.svelte';
  import AccentColorSetting from '../components/AccentColorSetting.svelte';
  import { APP_ICON_CONTROL_CLASS, APP_INLINE_BUTTON_CLASS } from '$lib/styles/appControls';
  import { themeListOrder } from '$lib/theme/themeListOrder';

  type ThemeRow = { id: string; name: string; description?: string };

  let schemes = $derived([
    { id: 'system', label: m.settings_theme_system(), icon: Monitor },
    { id: 'light', label: m.settings_theme_light(), icon: Sun },
    { id: 'dark', label: m.settings_theme_dark(), icon: Moon },
  ]);

  function themeRow(definition: ThemeDefinition): ThemeRow {
    const { id } = definition;
    const name = getLocale() === 'zh' ? definition.name.zh : definition.name.en;
    const { light, dark } = definition.tokens;
    const description = light && !dark
      ? m.settings_theme_light_only()
      : dark && !light ? m.settings_theme_dark_only() : undefined;
    return { id, name, description };
  }

  const definitions = $derived(new Map(settings.themes.map((theme) => [theme.id, theme])));
  const enabledIds = $derived(new Set(settings.themeStack));
  const listIds = $derived(
    themeListOrder(
      settings.themeOrder,
      settings.themeStack,
      settings.themes.map((theme) => theme.id),
    ),
  );
  const rows = $derived(listIds.map((id) => themeRow(definitions.get(id)!)));

  function setEnabled(id: string, enabled: boolean) {
    const next = new Set(enabledIds);
    if (enabled) next.add(id);
    else next.delete(id);
    settings.arrangeThemes(listIds, next);
  }

  function moveToTop(id: string) {
    settings.arrangeThemes([id, ...listIds.filter((item) => item !== id)], enabledIds);
  }
</script>

<!--
  预览用的颜色必须同时呈现两种明暗，不能跟随当前主题，所以这里直接取色值。
-->
{#snippet preview(dark: boolean)}
  <div class="flex h-full w-full {dark ? 'bg-[#121212]' : 'bg-[#ffffff]'}">
    <div class="h-full w-1/4 {dark ? 'bg-[#222328]' : 'bg-[#f7f7f8]'}"></div>
    <div class="flex flex-1 flex-col gap-1.5 p-2.5">
      <div class="h-1.5 w-4/5 rounded-full {dark ? 'bg-[#3a3b42]' : 'bg-[#e4e7ec]'}"></div>
      <div class="h-1.5 w-full rounded-full {dark ? 'bg-[#2c2d33]' : 'bg-[#f0f1f4]'}"></div>
      <div class="h-1.5 w-3/5 rounded-full {dark ? 'bg-[#2c2d33]' : 'bg-[#f0f1f4]'}"></div>
    </div>
  </div>
{/snippet}

{#snippet themeSwitch(row: ThemeRow, checked: boolean)}
  <Switch
    label={m.settings_theme_enabled({ name: row.name })}
    bind:checked={() => checked, (enabled) => setEnabled(row.id, enabled)}
  />
{/snippet}

<div class="space-y-8">
  <SettingsGroup title={m.settings_color_scheme_label()} plain>
    <div class="space-y-2">
      <div
        class="mx-auto aspect-[16/10] w-full max-w-[200px] overflow-hidden rounded-control shadow-app-control"
      >
        {#if settings.schemePreference === 'system'}
          <div class="relative h-full">
            <div class="absolute inset-0">{@render preview(false)}</div>
            <div class="theme-preview-dark absolute inset-0">{@render preview(true)}</div>
          </div>
        {:else}
          {@render preview(settings.themeScheme === 'dark')}
        {/if}
      </div>
      <SettingsSegmented
        id="settings-theme"
        ariaLabel={m.settings_color_scheme_label()}
        options={schemes}
        value={settings.schemePreference}
        onSelect={(value) => settings.setSchemePreference(parseSchemePreference(value))}
      />
    </div>
  </SettingsGroup>

  <SettingsGroup title={m.settings_theme_label()} description={m.settings_themes_description()}>
    {#if rows.length === 0}
      <p class="px-3 py-3 text-xs leading-relaxed text-text-muted">{m.settings_themes_empty()}</p>
    {:else}
      <ReorderableSettingsList
        {rows}
        label={m.settings_theme_label()}
        dividers
        onReorder={(ids) => settings.arrangeThemes(ids, enabledIds)}
      >
        {#snippet row(item, handle)}
          <SettingsRow title={item.name} description={item.description}>
            {#snippet startControl()}
              {@render handle()}
            {/snippet}
            {#snippet trailing()}
              <span class="flex items-center gap-2">
                <button
                  type="button"
                  class="{APP_ICON_CONTROL_CLASS} {item.id === listIds[0] ? 'invisible' : ''}"
                  aria-label={m.settings_theme_move_to_top({ name: item.name })}
                  title={m.settings_theme_move_to_top({ name: item.name })}
                  disabled={item.id === listIds[0]}
                  onclick={() => moveToTop(item.id)}
                >
                  <ArrowUpToLine size={16} aria-hidden="true" />
                </button>
                {@render themeSwitch(item, enabledIds.has(item.id))}
              </span>
            {/snippet}
          </SettingsRow>
        {/snippet}
      </ReorderableSettingsList>
    {/if}
  </SettingsGroup>

  {#if settings.accentPalette.type === 'invalid'}
    <SettingsGroup title={m.settings_accent_color()}>
      <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <p role="status" class="min-w-0 text-sm leading-relaxed text-text-secondary">
          {m.settings_accent_palette_invalid()}
        </p>
        <button
          type="button"
          class="touch-target min-h-10 {APP_INLINE_BUTTON_CLASS}"
          onclick={() => settings.resetInvalidAccentPalette()}
        >
          {m.settings_accent_reset_palette()}
        </button>
      </div>
    </SettingsGroup>
  {:else}
    <AccentColorSetting
      preferences={settings.accentPalette.preferences}
      scheme={settings.themeScheme}
      defaultColor={settings.themeDefaultAccent}
      onSelect={(value) => settings.setAccentSelection(value)}
      onAdd={(colors) => settings.addCustomAccent(colors)}
      onReplace={(id, colors) => settings.replaceCustomAccent(id, colors)}
      onRemove={(custom) => settings.removeCustomAccent(custom)}
    />
  {/if}
</div>

<style>
  /* 跟随系统时用对角线同时展示两套配色。 */
  .theme-preview-dark {
    clip-path: polygon(100% 0, 100% 100%, 0 100%);
  }
</style>
