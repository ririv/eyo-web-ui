import { MOCK_SSH_PROFILE } from '../platform/sshStorage';

/** 常驻项目、会话和文件预览共用同一台 Mock 设备和工作目录。 */
export const MOCK_REMOTE_WORKSPACE = {
  environmentId: `ssh:${MOCK_SSH_PROFILE.id}`,
  projectId: 'mock-project-remote-server',
  name: 'server',
  root: '/Users/demo/server',
  threadId: 'mock-remote-preview-thread-id',
} as const;
