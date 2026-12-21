import type { AppServerSkillMetadata } from '@ririv/codex-api';
import type { BridgeClient } from './appServer';
import { safeErrorKind } from '@ririv/shared-kit';
import { parseSkillDocument, type ParsedSkillDocument } from './skillDocument';

export type SkillDisplayInfo = {
  name: string;
  path: string;
  displayName: string;
  description: string;
  iconSrc: string | null;
  brandColor: string | null;
  enabled?: boolean;
};

export type SkillDetailInfo = SkillDisplayInfo & {
  scope: AppServerSkillMetadata['scope'];
  documentDescription: string;
  loadDocument: () => Promise<ParsedSkillDocument>;
};

export function skillDisplayName(skill: AppServerSkillMetadata) {
  const displayName = skill.interface?.displayName;
  if (displayName) return displayName;

  const [pluginName, skillName] = skill.name.split(':');
  if (pluginName && skillName) return `${skillName} (${pluginName})`;

  return skill.name;
}

export function skillDescription(skill: AppServerSkillMetadata) {
  return skill.interface?.shortDescription || skill.shortDescription || skill.description || '';
}

export function skillIconPath(skill: AppServerSkillMetadata) {
  return skill.interface?.iconSmall || skill.interface?.iconLarge || null;
}

export async function skillDisplayInfo(
  bridge: Pick<BridgeClient, 'fsReadFile'>,
  skill: AppServerSkillMetadata,
): Promise<SkillDetailInfo> {
  const iconPath = skillIconPath(skill);
  let iconSrc: string | null = null;
  try {
    iconSrc = await resolveSkillIconUrl(bridge, iconPath);
  } catch (error) {
    console.error('Failed to load skill icon', safeErrorKind(error));
  }

  // skills/list 不传自定义元数据。仅在可见行或详情需要时读取，同一目录快照共享一次读取。
  let document: Promise<ParsedSkillDocument> | undefined;
  return {
    name: skill.name,
    path: skill.path,
    scope: skill.scope,
    displayName: skillDisplayName(skill),
    description: skillDescription(skill),
    documentDescription: skill.description,
    loadDocument: () => document ??= readSkillDocument(bridge, skill.path)
      .then(parseSkillDocument)
      .catch((error) => {
        document = undefined;
        throw error;
      }),
    iconSrc,
    brandColor: skill.interface?.brandColor || null,
    enabled: skill.enabled,
  };
}

async function readSkillDocument(bridge: Pick<BridgeClient, 'fsReadFile'>, path: string) {
  const response = await bridge.fsReadFile({ path });
  const bytes = Uint8Array.from(atob(response.dataBase64), (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export async function resolveSkillIconUrl(
  bridge: Pick<BridgeClient, 'fsReadFile'>,
  iconPath: string | null | undefined,
) {
  if (!iconPath) return null;
  if (isBrowserAddressableIcon(iconPath)) return iconPath;

  const response = await bridge.fsReadFile({ path: iconPath });
  return `data:${mimeTypeFromPath(iconPath)};base64,${response.dataBase64}`;
}

function isBrowserAddressableIcon(iconPath: string) {
  return (
    iconPath.startsWith('http://') ||
    iconPath.startsWith('https://') ||
    iconPath.startsWith('data:') ||
    iconPath.startsWith('blob:') ||
    iconPath.startsWith('/mock-') ||
    iconPath.startsWith('/assets/') ||
    iconPath.startsWith('./') ||
    iconPath.startsWith('../')
  );
}

function mimeTypeFromPath(path: string) {
  const extension = path.split('.').pop()?.toLowerCase();
  switch (extension) {
    case 'svg':
      return 'image/svg+xml';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    default:
      return 'application/octet-stream';
  }
}
