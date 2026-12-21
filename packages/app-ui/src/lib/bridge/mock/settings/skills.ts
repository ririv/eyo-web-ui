import type { AppServerSkillsListResponse } from '@ririv/codex-api';
import { mockRpcRoutes } from '../rpc';
import type { MockPluginScenario } from './mcp';
import { mockSkillMetadataDemo } from '../fixtures/skillMetadataDemo';
import { mockWorkspaceDemoPlugin } from '../fixtures/workspaceDemoPlugin';
import { chatRenderingSkill, deviceSkill } from '../fixtures/bundledSkills';

export class MockSkills {
  skillsScenario: MockPluginScenario = 'normal';

  constructor(private readonly packageEnabled: () => boolean) {}

  async skillsList(): Promise<AppServerSkillsListResponse> {
    if (this.skillsScenario === 'error') {
      throw new Error('Mock skills list failure');
    }
    if (this.skillsScenario === 'empty') {
      return {
        data: [
          {
            cwd: '/sdcard/Folders/MyFolder',
            errors: [],
            skills: [],
          },
        ],
      };
    }
    return {
      data: [
        {
          cwd: '/sdcard/Folders/MyFolder',
          errors: [],
          skills: [
            ...[chatRenderingSkill, deviceSkill].map(({ name, title, description }) =>
              [name, title, null, description, '#475569', null]),
            [
              mockSkillMetadataDemo.name,
              mockSkillMetadataDemo.displayName,
              mockSkillMetadataDemo.shortDescription,
              mockSkillMetadataDemo.description,
              '#475569',
              null,
            ],
            ...(this.packageEnabled()
              ? mockWorkspaceDemoPlugin.skills.map(({ name, title, description }) =>
                  [name, title, null, description, '#475569', null])
              : []),
            [
              'python-transformer',
              'Python Transformer',
              '使用 NumPy 编写 Transformer',
              '为 Transformer 与 NumPy 相关任务提供实现、调试和验证指导。',
              '#2563eb',
              '/mock-skill-python.svg',
            ],
            [
              'code-review',
              'Code Review',
              '审查代码风险',
              '从正确性、安全性、性能和可维护性角度审查代码，并给出可执行建议。',
              '#0f766e',
              '/mock-skill-review.svg',
            ],
            [
              'test-writer',
              'Test Writer',
              '补充单元测试和边界用例',
              '根据现有行为补充单元测试、边界条件和必要的回归验证。',
              '#7c3aed',
              null,
            ],
            [
              'bug-hunter',
              'Bug Hunter',
              '定位潜在缺陷和回归',
              '分析复现路径与状态变化，定位潜在缺陷、回归来源和影响范围。',
              '#dc2626',
              null,
            ],
            [
              'docs-polish',
              'Docs Polish',
              '优化文档结构和表达',
              '检查文档的信息结构、术语一致性和表达清晰度，并完成针对性修改。',
              '#0891b2',
              null,
            ],
            [
              'api-designer',
              'API Designer',
              '设计接口和协议边界',
              '围绕明确的模块职责设计稳定接口、协议类型和错误边界。',
              '#ea580c',
              null,
            ],
            [
              'perf-check',
              'Performance Check',
              '分析性能瓶颈',
              '通过测量与调用链分析定位性能瓶颈，并验证优化是否有效。',
              '#65a30d',
              null,
            ],
            [
              'ui-review',
              'UI Review',
              '检查界面细节和一致性',
              '检查界面的布局、交互、响应式表现和视觉一致性，并记录可验证的问题。',
              '#db2777',
              null,
            ],
            [
              'release-note',
              'Release Note',
              '整理发布说明',
              '根据实际交付内容整理准确、可读且面向用户的发布说明。',
              '#475569',
              null,
            ],
            [
              'migration-plan',
              'Migration Plan',
              '规划迁移步骤',
              '梳理迁移边界、依赖关系、执行步骤和验证标准，形成可落地计划。',
              '#0d9488',
              null,
            ],
            [
              'security-review',
              'Security Review',
              '检查安全风险',
              '识别输入处理、权限边界和敏感数据流中的安全风险，并评估影响。',
              '#b91c1c',
              null,
            ],
            [
              'refactor-guide',
              'Refactor Guide',
              '制定重构方案',
              '根据现有结构和约束制定可分步验证、可安全回退的重构方案。',
              '#4f46e5',
              null,
            ],
          ].map(([name, displayName, shortDescription, description, brandColor, icon]) => {
            const packageSkill = mockWorkspaceDemoPlugin.skills.find((skill) => skill.name === name);
            return {
              name: name!,
              description: description!,
              interface: {
                displayName: displayName!,
                shortDescription: shortDescription ?? undefined,
                iconSmall: icon ?? undefined,
                iconLarge: icon ?? undefined,
                iconSmallUrl: null,
                iconLargeUrl: null,
                brandColor: brandColor!,
              },
              dependencies: undefined,
              path: packageSkill ? packageSkill.path : `/mock/skills/${name}/SKILL.md`,
              scope: 'user',
              enabled: true,
              pluginId: packageSkill ? mockWorkspaceDemoPlugin.id : null,
            };
          }),
        },
      ],
    };
  }

  readonly rpc = mockRpcRoutes([
    [
      'skills/list',
      async () => {
        return await this.skillsList();
      },
    ],
  ]);
}
