import * as m from '../paraglide/messages.js';
import {
  ExecutionEnvironmentUnavailableError,
  type ManualExecutionEnvironmentResolver,
} from '../appServer/api/execution-providers';
import { parseExecutionEnvironmentId } from './executionEnvironment';
import type { ExecutionEnvironmentService } from './executionEnvironmentService';
import type { SshExecutionApprovalProvider } from './sshExecutionApproval';

/**
 * 在真正要用到 SSH 环境时才建立连接。
 *
 * 选择环境只表达意图，连接推迟到发起会话或提交一轮输入时。
 * 宿主能完成身份校验和认证时直接连接；缺少输入才打开连接表单。
 */
export function createSshExecutionEnvironmentResolver(
  service: ExecutionEnvironmentService,
  approval: SshExecutionApprovalProvider,
): ManualExecutionEnvironmentResolver {
  return async (selection) => {
    const environment = parseExecutionEnvironmentId(selection.environmentId);
    if (environment.type !== 'ssh') {
      throw new ExecutionEnvironmentUnavailableError(
        m.execution_environment_manual_reconnect_required({ name: selection.displayName }),
      );
    }

    const result = await service.connectConfiguredSsh(environment.profileId);
    if (result.type === 'connected') return result.provider;
    const { verification, passwordStatus } = result;
    const profile = { ...result.profile, id: environment.profileId };
    const decision = await approval.request({
      type: 'connect',
      threadId: null,
      profile,
      verification,
      passwordStatus,
      // 环境已经由用户在设置里选好，连接成功即可直接使用，无需再确认一次绑定。
      bindCurrentThread: false,
    });
    if (decision.type !== 'connect') {
      throw new ExecutionEnvironmentUnavailableError(
        m.execution_environment_connect_cancelled({ name: selection.displayName }),
      );
    }

    const confirmed = await service.confirmProfile({ type: 'saved', profile }, decision.username);
    return service.connect(confirmed, decision.authentication, verification);
  };
}
