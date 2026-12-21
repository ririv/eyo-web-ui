import type { ThemeScheme } from '@ririv/theme-runtime';
import * as m from '$lib/paraglide/messages.js';
import type { CustomAccent } from '$lib/theme/accentPreference';

export function accentSchemeLabel(scheme: ThemeScheme): string {
  return scheme === 'light' ? m.settings_theme_light() : m.settings_theme_dark();
}

export function formatCustomAccent(accent: CustomAccent): string {
  return (['light', 'dark'] as const).flatMap((scheme) => {
    const color = accent[scheme];
    return color === null ? [] : [`${accentSchemeLabel(scheme)} ${color.toUpperCase()}`];
  }).join(' · ');
}
