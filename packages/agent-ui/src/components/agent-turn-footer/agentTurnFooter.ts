import { ChatRenderItemType, type ChatRenderItem } from '../../model/index.js';
import type { AgentTurnRunningStatus } from '../turn/agentTurnRunningStatus.js';
import { collectTurnArtifacts, type TurnArtifact } from './turnArtifacts.js';

export type AgentTurnFooterData = Readonly<{
  copyText: string;
  completedAtMs: number | null;
  durationMs: number | null;
  artifacts: TurnArtifact[];
}>;

export type AgentTurnFooterState =
  | Readonly<{ type: 'hidden' }>
  | Readonly<{ type: 'running'; status: AgentTurnRunningStatus }>
  | Readonly<{
      type: 'completed';
      footer: AgentTurnFooterData;
      showDuration: boolean;
      keepControlsVisible: boolean;
    }>;

export function agentTurnFooterFromItems(items: ChatRenderItem[]): AgentTurnFooterData | null {
  const agentMessages = items.filter((item) => item.type === ChatRenderItemType.AgentMessage);
  const lastAgentMessage = agentMessages.at(-1);
  if (!lastAgentMessage) return null;
  const copyText = agentMessages.map((item) => item.data.content).filter((text) => text.trim()).join('\n\n');
  if (!copyText) return null;

  return {
    copyText,
    completedAtMs: lastAgentMessage.data.turnCompletedAtMs ?? null,
    durationMs: lastAgentMessage.data.turnDurationMs ?? null,
    artifacts: collectTurnArtifacts(items),
  };
}
