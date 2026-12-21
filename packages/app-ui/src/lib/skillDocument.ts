import { parse } from 'yaml';

export type SkillDocumentMetadata = {
  license: string | null;
  compatibility: string | null;
  declaredTools: string | null;
  custom: { key: string; value: string }[];
};

export type ParsedSkillDocument = {
  body: string;
  origin: 'frontend' | 'platform' | null;
  metadata: SkillDocumentMetadata | null;
};

export function parseSkillDocument(source: string): ParsedSkillDocument {
  const start = /^\uFEFF?---[ \t]*\r?\n/.exec(source);
  if (!start) return { body: source, origin: null, metadata: null };

  const boundary = /^---[ \t]*(?:\r?\n|$)/gm;
  boundary.lastIndex = start[0].length;
  const end = boundary.exec(source);
  if (!end) throw new Error('技能元数据缺少结束分隔线');

  const body = source.slice(boundary.lastIndex);
  const fields: unknown = parse(source.slice(start[0].length, end.index), { mapAsMap: true });
  if (!(fields instanceof Map)) throw new Error('技能元数据必须是 YAML 映射');

  const license = displayText(fields.get('license'));
  const compatibility = displayText(fields.get('compatibility'));
  const declaredTools = displayText(fields.get('allowed-tools'));
  const customFields: unknown = fields.get('metadata');
  const custom: SkillDocumentMetadata['custom'] = [];
  let origin: ParsedSkillDocument['origin'] = null;
  if (customFields instanceof Map) {
    for (const [key, value] of customFields as Map<unknown, unknown>) {
      if (key === 'origin' && (value === 'frontend' || value === 'platform')) {
        origin = value;
        continue;
      }
      const text = displayText(value);
      if (typeof key === 'string' && key.trim() && text !== null) custom.push({ key, value: text });
    }
  }

  const metadata =
    license || compatibility || declaredTools || custom.length
      ? { license, compatibility, declaredTools, custom }
      : null;
  return { body, origin, metadata };
}

function displayText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null;
}
