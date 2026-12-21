import * as Lexical from 'lexical';
import type { ComposerInput } from '@ririv/codex-api-adapter';
import * as m from '$lib/paraglide/messages.js';
import type { DraftAttachment } from '../attachmentDraft';
import type { EditorContent } from '$lib/bridge/nativeEditor.svelte';
import { getMentionDataList } from '$lib/editor/lexicalConfig';
import { $composerText } from './composerQuote';

export type ComposerSubmission = { text: string; input: ComposerInput[] };

export type ComposerAttachment = DraftAttachment | { type: 'sketch'; id: string; url: string };

export function withComposerAttachments(
  submission: ComposerSubmission | null,
  attachments: readonly ComposerAttachment[],
): ComposerSubmission | null {
  if (!attachments.length) return submission;
  const paths: string[] = [];
  const images: ComposerInput[] = [];
  for (const attachment of attachments) {
    if (attachment.type === 'file') {
      const { path, cloud } = attachment;
      paths.push(JSON.stringify(cloud ? {
        path,
        status: cloud.status,
        ...(cloud.status === 'failed' ? { reason: cloud.reason } : {}),
        statusTool: 'attachment_download_status',
      } : path));
    } else images.push({ type: 'image', url: attachment.url });
  }
  let text = submission?.text ?? '';
  const input = [...(submission?.input ?? [])];
  if (paths.length) {
    // 普通文档没有专用输入类型。发送文件路径和 iCloud 状态快照，实时进度留给查询工具。
    const references = [m.input_attachments() + ':', ...paths].join('\n');
    text = text ? text + '\n\n' + references : references;
    if (input[0]?.type === 'text') input[0] = { type: 'text', text };
    else input.unshift({ type: 'text', text });
  }
  return { text, input: [...input, ...images] };
}

function submissionWithSkills(
  text: string,
  skills: Iterable<{ name: string; path: string }>,
): ComposerSubmission {
  const input: ComposerInput[] = [{ type: 'text', text }];
  const seen = new Set<string>();
  for (const { name, path } of skills) {
    if (seen.has(path)) continue;
    seen.add(path);
    input.push({ type: 'skill', name, path });
  }
  return { text, input };
}

export function nativeSubmission(content: EditorContent): ComposerSubmission {
  return submissionWithSkills(
    content.text,
    content.mentions.map(({ data }) => data).filter((data) => data.mentionType === 'skill'),
  );
}

export function lexicalSubmission(editor: Lexical.LexicalEditor): ComposerSubmission | null {
  return editor.getEditorState().read(() => {
    const root = Lexical.$getRoot();
    const text = $composerText();
    if (!text.trim()) return null;
    return submissionWithSkills(
      text,
      getMentionDataList(root).flatMap((mention) =>
        mention.mentionType === 'skill' && mention.name && mention.path
          ? [{ name: mention.name, path: mention.path }]
          : [],
      ),
    );
  });
}
