import manifest from '../../../../../../../examples/workspace-demo/plugin.json';
import mcp from '../../../../../../../examples/workspace-demo/mcp.json';
import background from '../../../../../../../examples/workspace-demo/io.github.ririv.app/background.jpg?inline';
import skillDocument from '../../../../../../../examples/workspace-demo/skills/workspace-overview/SKILL.md?raw';
import setupSkillDocument from '../../../../../../../examples/workspace-demo/skills/workspace-setup/SKILL.md?raw';
import type { AgentPluginContents } from '$lib/plugins/agentPluginPackages';

const id = `${manifest.name}@infinity-local`;
const skillName = 'workspace-overview';
const skills = [
  { name: skillName, title: '工作区速览', description: '展示工作区示例信息；只在用户明确要求演示工作区速览时使用。', document: skillDocument },
  { name: 'workspace-setup', title: '工作区准备建议', description: '演示如何查看工作区准备建议；只在用户要求查看示例建议时使用。', document: setupSkillDocument },
].map((skill) => ({ ...skill, path: `/mock/plugins/${id}/skills/${skill.name}/SKILL.md` }));

const contents: AgentPluginContents = {
  skills: skills.map(({ name, description }) => ({ name, description })),
  unreadableSkills: 0,
  mcpServers: Object.keys(mcp.mcpServers),
  hookEvents: [],
  appExtensions: ['backgroundImage'],
};

export const mockWorkspaceDemoPlugin = {
  id,
  manifest: { ...manifest, displayName: manifest.name },
  mcp,
  fingerprint: `${manifest.name}:${manifest.version}`,
  features: { hasSkills: true, hasMcp: true, hasBackground: true, hasHooks: false },
  background,
  contents,
  skills,
  skillName,
  skillDocument,
  skillPath: `/mock/plugins/${id}/skills/${skillName}/SKILL.md`,
} as const;
