// Mock 展示真实的前端技能文件；平台样例独立于本机安装了哪些宿主。
const chatRenderingSkillName = 'chat-rendering';
export const chatRenderingSkill = {
  name: chatRenderingSkillName, title: 'Chat Rendering',
  description: 'Format chat with math, charts, diagrams, and previews.',
  path: `/mock/skills/${chatRenderingSkillName}/SKILL.md`,
  assetPath: `./frontend-skills/${chatRenderingSkillName}/SKILL.md`,
} as const;

export const deviceSkill = {
  name: 'device-demo', title: '设备工具示例',
  description: '演示由宿主提供的设备工具。',
  path: '/mock/skills/device-demo/SKILL.md',
  document: '---\nname: device-demo\ndescription: 演示由宿主提供的设备工具。\nmetadata:\n  origin: platform\n---\n\n此技能用于验证平台来源的展示。',
} as const;
