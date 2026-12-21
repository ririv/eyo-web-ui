import type { AppPluginDefinition, UiIcon } from './types';
import type { DynamicPluginPackage, DynamicClientPluginActivation } from './dynamicTypes';

/** 执行入口不拥有安装来源或会话归属。 */
export type ExecutableAppPluginPackage = Omit<DynamicPluginPackage, 'ownerThreadId' | 'createdAt'>;

export function createEmojiPluginIcon(emoji: string): UiIcon {
  return {
    mount(host, props) {
      const icon = document.createElement('span');
      icon.textContent = emoji;
      icon.style.fontSize = `${props.size}px`;
      if (props.className) icon.className = props.className;
      host.append(icon);
      return () => icon.remove();
    },
  };
}

export function createExecutablePluginDefinition(
  pkg: ExecutableAppPluginPackage,
  evaluate: (pkg: ExecutableAppPluginPackage) => DynamicClientPluginActivation,
): AppPluginDefinition {
  const activation = evaluate(pkg);
  return {
    id: pkg.pluginId,
    version: pkg.packageId,
    name: pkg.name,
    description: pkg.purpose,
    icon: createEmojiPluginIcon(pkg.appearance.value),
    capabilities: pkg.capabilities,
    apply: activation.apply,
  };
}
