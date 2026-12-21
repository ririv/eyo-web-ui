import type { ProviderModelGroup } from '$lib/settings/modelCatalog';
import { orderModelConnections, type ModelConnectionPreferences } from '$lib/settings/modelConnectionPreferences';
import type { CatalogState, CatalogTarget } from '$lib/settings/providerModelCatalogs';

type DirectoryEntry = { target: CatalogTarget; state: CatalogState | undefined };

export function buildSelectorSections(
  modelGroups: ProviderModelGroup[],
  directorySections: DirectoryEntry[],
  { order, disabled }: ModelConnectionPreferences,
  isEnabled: (providerId: string, modelId: string) => boolean,
) {
  // 只调整选择器可选条目；当前模型和推理参数继续从完整目录读取。
  const groups = modelGroups.flatMap((group) => {
    const directory = directorySections.find(({ target }) => target.provider.id === group.providerId);
    const models = group.models.filter((model) =>
      isEnabled(group.providerId, model.model),
    );
    return models.length || (directory && directory.state?.type !== 'ready')
      ? [{ ...group, models, directory }]
      : [];
  });
  const emptyGroups = directorySections.flatMap((entry) => {
    const { target, state } = entry;
    if (
      state?.type === 'ready' ||
      groups.some((group) => group.providerId === target.provider.id)
    )
      return [];
    return [
      {
        providerId: target.provider.id,
        providerName: target.provider.name,
        models: [],
        directory: entry,
      },
    ];
  });
  return orderModelConnections(
    [...groups, ...emptyGroups].filter((group) => !disabled.includes(group.providerId)),
    order,
  );
}

export function filterSelectorSections(
  sections: ReturnType<typeof buildSelectorSections>,
  query: string,
  openAiLabel: string,
) {
  const term = query.trim().toLowerCase();
  if (!term) return sections;
  return sections.flatMap((section) => {
    const providerNames = section.providerId === 'openai'
      ? [section.providerName, openAiLabel] : [section.providerName];
    const models = section.models.filter((model) =>
      [model.displayName, model.model, ...providerNames].some((word) => word.toLowerCase().includes(term)),
    );
    return models.length ? [{ ...section, models }] : [];
  });
}
