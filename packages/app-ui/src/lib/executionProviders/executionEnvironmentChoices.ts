import type { ExecutionEnvironmentSelection } from './executionEnvironmentSelectionRepository';
import type {
  ConnectedExecutionProvider,
  ExecutionProviderCandidate,
} from '../appServer/api/execution-providers';
import {
  executionEnvironmentId,
  parseExecutionEnvironmentId,
  type ExecutionEnvironment,
} from './executionEnvironment';
import {
  sshConnectionProfileLabel,
  type SshConnectionProfile,
} from './sshConnectionProfile';
import * as m from '../paraglide/messages.js';

/**
 * 一个可选的执行环境。
 *
 * profile 只有 SSH 才有，它带来编辑和删除两项多余的能力；本机与平台发现的环境
 * 不是用户创建的，没有这两个动作。
 */
export type ExecutionEnvironmentChoice = {
  environmentId: string;
  displayName: string;
  environment: ExecutionEnvironment;
  connected: boolean;
  platformOs?: string;
  profile?: SshConnectionProfile;
};

export type ExecutionEnvironmentSources = {
  profiles: SshConnectionProfile[];
  connectedProviders: ConnectedExecutionProvider[];
  availableProviders: ExecutionProviderCandidate[];
};

/**
 * 把三个来源合成同一张候选列表：本机、用户保存的 SSH、平台发现的环境。
 *
 * 设置页和输入区问的是同一个问题「下一个会话在哪里执行」，列表就必须由同一处
 * 生成。之前两边各列一遍，结果输入区漏掉了 SSH——SSH 存在本地配置里，不会出现
 * 在 RPC 发现结果中，必须显式并进来，否则在设置页选中的 SSH 在输入区既看不到
 * 也选不了。
 */
export function listExecutionEnvironmentChoices(
  sources: ExecutionEnvironmentSources,
): ExecutionEnvironmentChoice[] {
  const seen: string[] = [];
  const choices: ExecutionEnvironmentChoice[] = [];

  const push = (choice: ExecutionEnvironmentChoice) => {
    if (seen.includes(choice.environmentId)) return;
    seen.push(choice.environmentId);
    choices.push(choice);
  };

  const connectedById = new Map(sources.connectedProviders.map((provider) => [provider.environmentId, provider]));

  push({
    environmentId: 'local',
    displayName: m.execution_environment_local(),
    environment: { type: 'local' },
    // 本机不需要建立连接，它始终可用。
    connected: true,
  });

  for (const profile of sources.profiles) {
    const environment: ExecutionEnvironment = { type: 'ssh', profileId: profile.id };
    const environmentId = executionEnvironmentId(environment);
    push({
      environmentId,
      displayName: sshConnectionProfileLabel(profile),
      environment,
      connected: connectedById.has(environmentId),
      platformOs: connectedById.get(environmentId)?.platformOs,
      profile,
    });
  }

  for (const provider of [...sources.connectedProviders, ...sources.availableProviders]) {
    push({
      environmentId: provider.environmentId,
      displayName: provider.displayName,
      environment: parseExecutionEnvironmentId(provider.environmentId),
      connected: connectedById.has(provider.environmentId),
      platformOs: connectedById.get(provider.environmentId)?.platformOs,
    });
  }

  return choices;
}

/** 新会话只选择设备；同机 Provider 由宿主作为命令执行器提供。 */
export function listConversationEnvironmentChoices(
  sources: ExecutionEnvironmentSources,
): ExecutionEnvironmentChoice[] {
  return listExecutionEnvironmentChoices(sources).filter(
    (choice) => choice.environment.type === 'local' || choice.environment.type === 'ssh',
  );
}

/**
 * 由本地已知信息拼出选择意图；本机返回 null，因为它表示「没有选择任何环境」。
 *
 * 这里不查询远端：显示名和重连方式在 SSH 配置或环境发现结果里都已经有了，
 * 选中不该为了拿这两个字段而先连一次。
 */
export function executionEnvironmentSelection(
  choice: ExecutionEnvironmentChoice,
  sources: ExecutionEnvironmentSources,
): ExecutionEnvironmentSelection | null {
  if (choice.environment.type === 'local') return null;

  if (choice.environment.type === 'ssh') {
    // SSH 凭据不持久化，重连只能由用户在使用时重新确认。
    return {
      environmentId: choice.environmentId,
      displayName: choice.displayName,
      reconnect: { type: 'manual' },
    };
  }

  const connected = sources.connectedProviders.find(
    (provider) => provider.environmentId === choice.environmentId,
  );
  if (connected) {
    return {
      environmentId: choice.environmentId,
      displayName: connected.displayName,
      reconnect: connected.reconnect,
    };
  }

  const candidate = sources.availableProviders.find(
    (provider) => provider.environmentId === choice.environmentId,
  );
  if (!candidate) return null;
  return {
    environmentId: choice.environmentId,
    displayName: candidate.displayName,
    reconnect: { type: 'platformProvider', providerId: candidate.id },
  };
}
