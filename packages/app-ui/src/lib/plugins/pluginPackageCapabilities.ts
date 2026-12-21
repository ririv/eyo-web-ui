import type { AppPluginCapability } from '@ririv/app-plugin-runtime';
import type { AgentPluginFeatures } from './agentPluginPackages';

export type PluginPackageCapability = 'skills' | 'mcp' | 'hooks' | 'extension';

export function installedPackageCapabilities(features: AgentPluginFeatures): PluginPackageCapability[] {
  const capabilities: PluginPackageCapability[] = [];
  if (features.hasSkills) capabilities.push('skills');
  if (features.hasMcp) capabilities.push('mcp');
  if (features.hasHooks) capabilities.push('hooks');
  if (features.hasBackground) capabilities.push('extension');
  return capabilities;
}

export function builtInPackageCapabilities(capabilities: readonly AppPluginCapability[]): PluginPackageCapability[] {
  return capabilities.length > 0 ? ['extension'] : [];
}
