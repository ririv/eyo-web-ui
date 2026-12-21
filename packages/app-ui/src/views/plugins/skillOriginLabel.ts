import type { ParsedSkillDocument } from '$lib/skillDocument';
import * as m from '$lib/paraglide/messages.js';

export function skillOriginLabel(origin: NonNullable<ParsedSkillDocument['origin']>) {
  return origin === 'frontend' ? m.plugins_skill_origin_frontend() : m.plugins_skill_origin_platform();
}
