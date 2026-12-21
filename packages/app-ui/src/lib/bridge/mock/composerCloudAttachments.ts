import type { ComposerCloudStatusReader, PickedAttachment } from '../composerAttachments';

export const MOCK_COMPOSER_CLOUD_ATTACHMENTS = 'debug/composer/cloud-attachments';

const report = '/mock/icloud/报告.pdf';
let started = 0;

export function isMockComposerCloudAttachment(path: string) {
  return path === report;
}

export function mockComposerCloudAttachments(): PickedAttachment[] {
  started = Date.now();
  return [
    { type: 'file', path: report, name: '报告.pdf', cloud: { status: 'downloading' } },
    { type: 'file', path: '/mock/icloud/明细.xlsx', name: '明细.xlsx', cloud: { status: 'failed', reason: 'offline' } },
  ];
}

export const mockComposerCloudStatus: ComposerCloudStatusReader = async (path) => {
  if (path !== report) throw new Error('未知的 Mock 附件');
  const elapsed = Date.now() - started;
  if (elapsed >= 10000) return { status: 'ready' };
  if (elapsed >= 3000) return { status: 'downloading', percent: elapsed / 100 };
  return { status: 'downloading' };
};
