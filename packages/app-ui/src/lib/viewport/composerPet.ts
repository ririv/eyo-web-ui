import { readable } from 'svelte/store';
import { BuildFeature, isFeatureEnabled } from '../developmentFeatures';

export const COMPOSER_PET_STORAGE_KEY = 'infinity.composerPet.enabled';

export const composerPetRuntime = readable(false, (set) => {
  if (typeof window === 'undefined') return;
  set(isFeatureEnabled(BuildFeature.ComposerPet)
    || (import.meta.env.DEV && new URLSearchParams(location.search).get('composerPet') === 'web'));
});
