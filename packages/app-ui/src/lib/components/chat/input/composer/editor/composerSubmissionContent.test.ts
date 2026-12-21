import { $createParagraphNode, $createTextNode, $getRoot, createEditor } from 'lexical';
import { describe, expect, it } from 'vitest';
import { createMentionNode, MentionNode, type MentionData } from '$lib/editor/lexicalConfig';
import { lexicalSubmission, nativeSubmission, withComposerAttachments } from './composerSubmissionContent';

const skill: MentionData = {
  mentionType: 'skill',
  label: '$review',
  name: 'review',
  path: '/skills/review',
  displayName: 'Review',
};
const file: MentionData = {
  mentionType: 'file',
  label: 'README.md',
  name: 'README.md',
  path: 'README.md',
  displayName: 'README.md',
};

describe('输入内容序列化', () => {
  it('支持只发送图片，带文字时不改变文字及技能的顺序', () => {
    const url = 'data:image/png;base64,iVBORw0KGgo=';
    const sketch = { type: 'sketch', id: '1', url } as const;
    expect(withComposerAttachments(null, [sketch])).toEqual({ text: '', input: [{ type: 'image', url }] });
    const text = nativeSubmission({ text: '看这张草图', mentions: [{ data: skill, start: 0, end: 0 }] });
    const photoUrl = 'data:image/jpeg;base64,/9j/';
    expect(withComposerAttachments(text, [{ type: 'image', id: '2', name: 'photo.jpg', url: photoUrl }, sketch])).toEqual({
      text: text.text, input: [...text.input, { type: 'image', url: photoUrl }, { type: 'image', url }],
    });
  });
  it('文件可单独发送，路径按字符串转义且不丢失输入中的技能', () => {
    const path = '/tmp/doc/文档 "1"\\n.txt';
    const file = { type: 'file', id: '3', name: '文档.txt', path } as const;
    const alone = withComposerAttachments(null, [file])!;
    expect(alone.text).toContain(JSON.stringify(path));
    expect(alone.input).toEqual([{ type: 'text', text: alone.text }]);
    const text = nativeSubmission({ text: '检查', mentions: [{ data: skill, start: 0, end: 0 }] });
    const result = withComposerAttachments(text, [file])!;
    expect(result.text).toBe(text.text + '\n\n' + alone.text);
    expect(result.input).toEqual([{ type: 'text', text: result.text }, text.input[1]]);
  });

  it('下载中的 iCloud 原件可发送；Agent 收到状态快照和查询入口，不收到进度快照', () => {
    const path = '/private/var/mobile/Library/Mobile Documents/报告.pdf';
    const result = withComposerAttachments(null, [
      { type: 'file', id: 'cloud', name: '报告.pdf', path, cloud: { status: 'downloading', percent: 28.6 } },
    ])!;
    expect(JSON.parse(result.text.split('\n')[1]!)).toEqual({
      path, status: 'downloading', statusTool: 'attachment_download_status',
    });
    expect(result.input).toEqual([{ type: 'text', text: result.text }]);
  });

  it('区分下载失败和无法查询状态', () => {
    const file = { type: 'file', id: 'cloud', name: '报告.pdf', path: '/icloud/报告.pdf' } as const;
    const offline = withComposerAttachments(null, [{ ...file, cloud: { status: 'failed', reason: 'offline' } }])!;
    expect(JSON.parse(offline.text.split('\n')[1]!)).toMatchObject({ status: 'failed', reason: 'offline' });
    const unknown = withComposerAttachments(null, [
      { ...file, cloud: { status: 'unknown' } },
    ])!;
    expect(JSON.parse(unknown.text.split('\n')[1]!)).toMatchObject({ status: 'unknown' });
  });

  it('Web 与原生都保留正文，只给重复技能附加一次结构化输入', () => {
    const editor = createEditor({
      nodes: [MentionNode],
      onError: (error) => {
        throw error;
      },
    });
    editor.update(
      () => {
        $getRoot().append(
          $createParagraphNode().append(
            $createTextNode('检查 '),
            createMentionNode(file),
            $createTextNode(' '),
            createMentionNode(skill),
            $createTextNode(' '),
            createMentionNode(skill),
          ),
        );
      },
      { discrete: true },
    );
    const text = editor.getEditorState().read(() => $getRoot().getTextContent());
    const expected = {
      text,
      input: [
        { type: 'text', text },
        { type: 'skill', name: skill.name, path: skill.path },
      ],
    };
    expect(lexicalSubmission(editor)).toEqual(expected);
    const mentions = [file, skill, skill].map((data, index) => ({
      start: index,
      end: index + 1,
      data,
    }));
    expect(nativeSubmission({ text, mentions })).toEqual(expected);
  });

  it('Web 草稿只有空白时不生成提交内容', () => {
    const editor = createEditor();
    editor.update(
      () => {
        $getRoot().append($createParagraphNode().append($createTextNode('  ')));
      },
      { discrete: true },
    );
    expect(lexicalSubmission(editor)).toBeNull();
  });
});
