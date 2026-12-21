const name = 'skill-metadata-demo';
const description =
  '根据项目说明、会议纪要和最近的进展记录整理一份交接清单。先归纳已完成的工作和仍然存在的风险，再列出下一位接手人需要确认的事项、优先阅读的资料，以及可以立即开始的任务。适用于团队成员轮换、项目暂停后重启或阶段性交接。';

export const mockSkillMetadataDemo = {
  name,
  displayName: '项目交接清单',
  shortDescription: '演示技能元数据',
  description,
  path: `/mock/skills/${name}/SKILL.md`,
  document: `---
name: ${name}
description: ${description}
license: MIT
compatibility: >-
  需要能读取项目中的 Markdown 文档和本地进展记录，不需要网络访问或额外依赖。如果项目资料分散在多个目录，请提前指定可读取的范围；没有权限的文件只记录为待补充项，不修改源文件。
metadata:
  author: 示例工作组
  version: "1.2.0"
  category: 项目管理
allowed-tools: Read
---

## 使用方式

阅读项目说明和最近的进展记录，整理一份可交接的清单。

- 概括已完成的工作。
- 列出待办和需要确认的事项。
- 指明下一位接手人应先看哪些文档。
`,
} as const;
