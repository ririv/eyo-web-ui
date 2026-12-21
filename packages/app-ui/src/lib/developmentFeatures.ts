import { EXPERIMENTAL_FEATURES, type BuildFeature, type EnabledFeatures } from './buildFeatures';
import { isMock } from './bridge/mockMode';

export { BuildFeature, type EnabledFeatures } from './buildFeatures';

declare const __EYO_BUILD_FEATURES__: EnabledFeatures;

type ExperimentalFeatureControl =
  | { type: 'unavailable' }
  | { type: 'available'; enabled: boolean };

const STORAGE_KEY = 'infinity.mock-controls.experimental-features';
const experimentalFeatures: ReadonlySet<BuildFeature> = new Set(EXPERIMENTAL_FEATURES);

/** Mock preferences can only suppress experimental features selected at build time. */
export function resolveFeatureAvailability(
  builtFeatures: EnabledFeatures,
  context: 'mock-development' | 'standard',
  storage?: Pick<Storage, 'getItem'>,
): { enabledFeatures: EnabledFeatures; control: ExperimentalFeatureControl } {
  if (context === 'standard' || !builtFeatures.some((feature) => experimentalFeatures.has(feature))) {
    return { enabledFeatures: builtFeatures, control: { type: 'unavailable' } };
  }

  const enabled = storage?.getItem(STORAGE_KEY) !== 'disabled';
  return {
    enabledFeatures: enabled
      ? builtFeatures
      : builtFeatures.filter((feature) => !experimentalFeatures.has(feature)),
    control: { type: 'available', enabled },
  };
}

const availability = resolveFeatureAvailability(
  __EYO_BUILD_FEATURES__,
  isMock ? 'mock-development' : 'standard',
  isMock && typeof window !== 'undefined' ? window.localStorage : undefined,
);

export function isFeatureEnabled(
  feature: BuildFeature,
  features: EnabledFeatures = availability.enabledFeatures,
): boolean {
  return features.includes(feature);
}

export function experimentalFeatureControl(): ExperimentalFeatureControl {
  return availability.control;
}

/** Reload to keep navigation and plugin lifetimes in sync with the Mock toggle. */
export function reloadWithExperimentalFeatures(enabled: boolean): void {
  if (availability.control.type !== 'available') {
    throw new Error('当前构建没有可切换的实验性功能');
  }
  if (enabled) window.localStorage.removeItem(STORAGE_KEY);
  else window.localStorage.setItem(STORAGE_KEY, 'disabled');
  window.location.reload();
}
