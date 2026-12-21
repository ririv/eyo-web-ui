import { describe, expect, it } from 'vitest';
import { mockSkillMetadataDemo } from './bridge/mock/fixtures/skillMetadataDemo';
import { parseSkillDocument } from './skillDocument';

describe('parseSkillDocument', () => {
  it('把演示里的可选字段和 Markdown 正文分别读出', () => {
    const document = parseSkillDocument(mockSkillMetadataDemo.document);
    expect(document.metadata).toEqual({
      license: 'MIT',
      compatibility:
        '需要能读取项目中的 Markdown 文档和本地进展记录，不需要网络访问或额外依赖。如果项目资料分散在多个目录，请提前指定可读取的范围；没有权限的文件只记录为待补充项，不修改源文件。',
      declaredTools: 'Read',
      custom: [
        { key: 'author', value: '示例工作组' },
        { key: 'version', value: '1.2.0' },
        { key: 'category', value: '项目管理' },
      ],
    });
    expect(document.body.trimStart()).toMatch(/^## 使用方式/);
    expect(document.body).not.toContain('allowed-tools:');
  });

  it('只有必填字段时，不额外生成技能信息区的数据', () => {
    const source = '\uFEFF---\r\nname: example\r\ndescription: Example\r\n---\r\n# 正文';
    expect(parseSkillDocument(source)).toEqual({ body: '# 正文', origin: null, metadata: null });
  });

  it('没有 YAML 开始分隔线时保留正文和分隔线', () => {
    const body = '## 使用方式\n\n---\n\n正文';
    expect(parseSkillDocument(body)).toEqual({ body, origin: null, metadata: null });
  });

  it('元数据缺少结束分隔线时不把它当成正文', () => {
    expect(() => parseSkillDocument('---\nname: incomplete')).toThrow();
  });

  it.each(['frontend', 'platform'])('来源 %s 用于徽标，不再重复生成自定义字段', (origin) => {
    expect(parseSkillDocument(`---\nmetadata:\n  origin: ${origin}\n---\n正文`))
      .toEqual({ body: '正文', origin, metadata: null });
  });

  it('保留第三方自定义的同名字段，不把它分类为内置技能', () => {
    const doc = parseSkillDocument('---\nmetadata:\n  origin: lab\n---\n');
    expect(doc.origin).toBeNull();
    expect(doc.metadata?.custom).toEqual([{ key: 'origin', value: 'lab' }]);
  });
});
