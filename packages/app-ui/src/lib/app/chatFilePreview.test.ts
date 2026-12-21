import type { WorkspacePreviewDescriptor } from '@ririv/app-plugin-runtime';
import { expect, it, vi } from 'vitest';
import type { SessionListItem } from '$lib/types';
import { createChatFilePreview } from './chatFilePreview.svelte';
import type { RemotePreviewLease } from './remoteFilePreview';

const pdf: WorkspacePreviewDescriptor = {
  url: 'app-preview://preview/test/report.pdf', displayName: 'report.pdf', kind: 'pdf', mimeType: 'application/pdf',
  contextMode: 'single-file', size: 12, etag: null, charset: null, supportsRange: false,
};

function remotePorts() {
  return { open: vi.fn(), close: vi.fn().mockResolvedValue(null) };
}

function session(primaryEnvironmentId: SessionListItem['primaryEnvironmentId']): SessionListItem {
  return {
    threadId: 'thread', title: '测试', lastModified: '', cwd: '/work/project',
    primaryEnvironmentId, parentThreadId: null, agentNickname: null, agentRole: null, canAcceptDirectInput: true,
  };
}

it.each([undefined, null])('不查询无法确定执行环境的路径（%s）', (environmentId) => {
  const openPreview = vi.fn();
  const remote = remotePorts();
  const preview = createChatFilePreview({ listFiles: vi.fn(), openPreview }, () => session(environmentId), () => true, remote);
  expect(preview.open({ threadId: 'thread' }, './preview.csv')).toBe(true);
  expect(preview.state).toMatchObject({ type: 'error', reason: 'environment' });
  expect(openPreview).not.toHaveBeenCalled();
  expect(remote.open).not.toHaveBeenCalled();
});

it('远程相对路径按所属会话解析，不回落到本机；关闭时释放票据', async () => {
  const remote = remotePorts();
  const lease = { ...pdf, url: 'http://127.0.0.1:12121/preview/id/report.pdf', previewId: 'id' };
  remote.open.mockResolvedValue(lease);
  const openPreview = vi.fn();
  const preview = createChatFilePreview({ listFiles: vi.fn(), openPreview }, () => session('ssh:report'), () => true, remote);
  expect(preview.open({ threadId: 'thread' }, '../results/report.pdf')).toBe(true);
  expect(remote.open).toHaveBeenCalledExactlyOnceWith('ssh:report', '/work/results/report.pdf');
  expect(openPreview).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(preview.state).toMatchObject({ type: 'ready', request: { file: lease } }));
  preview.close();
  expect(remote.close).toHaveBeenCalledExactlyOnceWith('id');
});

it('远程读取失败不会读取本机同名文件', async () => {
  const remote = remotePorts();
  remote.open.mockRejectedValue(new Error('远端已断开'));
  const openPreview = vi.fn();
  const preview = createChatFilePreview({ listFiles: vi.fn(), openPreview }, () => session('ssh:report'), () => true, remote);
  preview.open({ threadId: 'thread' }, '/work/report.pdf');
  await vi.waitFor(() => expect(preview.state).toMatchObject({ type: 'error', reason: 'read' }));
  expect(openPreview).not.toHaveBeenCalled();
});

it('下载完整文本时按字节报告进度，再交给预览器', async () => {
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const bytes = new TextEncoder().encode('进度');
  const response = new Response(new ReadableStream({ start(controller) { stream = controller; } }), {
    headers: { 'Content-Length': String(bytes.length) },
  });
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);
  const remote = remotePorts();
  remote.open.mockResolvedValue({
    ...pdf, previewId: 'text', displayName: 'report.txt', kind: 'text', mimeType: 'text/plain',
  });
  try {
    const preview = createChatFilePreview(
      { listFiles: vi.fn(), openPreview: vi.fn() }, () => session('ssh:report'), () => true, remote,
    );
    preview.open({ threadId: 'thread' }, '/work/report.txt');
    stream.enqueue(bytes.slice(0, 2));
    await vi.waitFor(() => expect(preview.state).toMatchObject({
      type: 'downloading', progress: { type: 'known', received: 2, total: bytes.length },
    }));
    // 中文字符跨块时也要保留原文。
    stream.enqueue(bytes.slice(2));
    stream.close();
    await vi.waitFor(() => expect(preview.state).toMatchObject({ type: 'ready', request: { text: '进度' } }));
  } finally {
    fetch.mockRestore();
  }
});

it('关闭预览后收到远程票据会立即释放', async () => {
  const remote = remotePorts();
  const pending = Promise.withResolvers<RemotePreviewLease>();
  remote.open.mockReturnValue(pending.promise);
  const preview = createChatFilePreview(
    { listFiles: vi.fn(), openPreview: vi.fn() }, () => session('ssh:report'), () => true, remote,
  );
  preview.open({ threadId: 'thread' }, '/work/report.pdf');
  preview.close();
  pending.resolve({ ...pdf, previewId: 'late-id' });
  await vi.waitFor(() => expect(remote.close).toHaveBeenCalledExactlyOnceWith('late-id'));
  expect(preview.state).toEqual({ type: 'closed' });
});

it('关闭后忽略迟到的宿主响应', async () => {
  const { promise, resolve } = Promise.withResolvers<WorkspacePreviewDescriptor | null>();
  const openPreview = vi.fn(() => promise);
  const preview = createChatFilePreview({ listFiles: vi.fn(), openPreview }, () => session('local'), () => true, remotePorts());
  preview.open({ threadId: 'thread' }, './preview.svg');
  expect(preview.state).toMatchObject({ type: 'loading', title: 'preview.svg' });
  expect(openPreview).toHaveBeenCalledExactlyOnceWith({ target: {
    type: 'workspaceFile', workspaceId: '/work/project', relativePath: 'preview.svg',
  } });
  preview.close();
  resolve(null);
  await promise;
  expect(preview.state).toEqual({ type: 'closed' });
});

it('已知本机且没有会话目录时，也能打开绝对路径文件', async () => {
  const descriptor = pdf;
  const openPreview = vi.fn(async () => descriptor);
  const preview = createChatFilePreview({ listFiles: vi.fn(), openPreview }, () => ({ ...session('local'), cwd: '' }), () => true, remotePorts());
  expect(preview.open({ threadId: 'thread' }, 'file:///Downloads/report.pdf')).toBe(true);
  expect(openPreview).toHaveBeenCalledExactlyOnceWith({ target: { type: 'localFile', path: '/Downloads/report.pdf' } });
  await vi.waitFor(() => expect(preview.state).toMatchObject({ type: 'ready', request: { file: descriptor } }));
});
