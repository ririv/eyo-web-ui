import type {
  AppServerThreadArchiveResponse,
  AppServerThreadBackgroundTerminalsTerminateResponse,
  AppServerThreadCompactStartResponse,
  AppServerThreadDeleteResponse,
  AppServerThreadForkParams,
  AppServerThreadForkResponse,
  AppServerThreadListParams,
  AppServerThreadListResponse,
  AppServerThreadRevertResponse,
  AppServerThreadQueueAddParams,
  AppServerThreadQueueAddResponse,
  AppServerThreadQueueDeleteParams,
  AppServerThreadQueueDeleteResponse,
  AppServerThreadQueueListParams,
  AppServerThreadQueueListResponse,
  AppServerThreadQueueReorderParams,
  AppServerThreadQueueReorderResponse,
  AppServerThreadQueueStartParams,
  AppServerThreadQueueStartResponse,
  AppServerThreadQueueUpdateParams,
  AppServerThreadQueueUpdateResponse,
  AppServerThreadSetNameResponse,
  AppServerThreadStartParams,
  AppServerThreadStartResponse,
  AppServerThreadTurnsListParams,
  AppServerThreadTurnsListResponse,
  AppServerThreadUnarchiveResponse,
  AppServerThreadUnsubscribeResponse,
  AppServerTurnInterruptResponse,
  AppServerTurnStartParams,
  AppServerTurnStartResponse,
  AppServerTurnSteerParams,
  AppServerTurnSteerResponse,
} from '../protocol';
import type { CodexRpcClient } from '../rpc';
import type { CollaborationModeListResponse } from '../generated/app-server-protocol/v2/CollaborationModeListResponse';
import type { ThreadBackgroundTerminalsCleanResponse } from '../generated/app-server-protocol/v2/ThreadBackgroundTerminalsCleanResponse';
import type { ThreadBackgroundTerminalsListParams } from '../generated/app-server-protocol/v2/ThreadBackgroundTerminalsListParams';
import type { ThreadBackgroundTerminalsListResponse } from '../generated/app-server-protocol/v2/ThreadBackgroundTerminalsListResponse';
import type { ThreadRealtimeAppendTextResponse } from '../generated/app-server-protocol/v2/ThreadRealtimeAppendTextResponse';
import type { ThreadRealtimeStartResponse } from '../generated/app-server-protocol/v2/ThreadRealtimeStartResponse';
import type { ThreadRealtimeStopResponse } from '../generated/app-server-protocol/v2/ThreadRealtimeStopResponse';
import type { ThreadSectionCreateParams } from '../generated/app-server-protocol/v2/ThreadSectionCreateParams';
import type { ThreadSectionCreateResponse } from '../generated/app-server-protocol/v2/ThreadSectionCreateResponse';
import type { ThreadSectionListParams } from '../generated/app-server-protocol/v2/ThreadSectionListParams';
import type { ThreadSectionListResponse } from '../generated/app-server-protocol/v2/ThreadSectionListResponse';
import type { ThreadSectionMoveParams } from '../generated/app-server-protocol/v2/ThreadSectionMoveParams';
import type { ThreadSectionMoveResponse } from '../generated/app-server-protocol/v2/ThreadSectionMoveResponse';

export function createThreadApi(client: CodexRpcClient) {
  return {
    threadTurnsList(params: AppServerThreadTurnsListParams) {
      return client.rpc<AppServerThreadTurnsListResponse>('thread/turns/list', params);
    },

    threadList(params: AppServerThreadListParams) {
      return client.rpc<AppServerThreadListResponse>('thread/list', params);
    },

    threadStart(params: AppServerThreadStartParams) {
      return client.rpc<AppServerThreadStartResponse>('thread/start', params);
    },

    threadDelete(threadId: string) {
      return client.rpc<AppServerThreadDeleteResponse>('thread/delete', { threadId });
    },

    turnStart(params: AppServerTurnStartParams) {
      return client.rpc<AppServerTurnStartResponse>('turn/start', params);
    },

    turnSteer(params: AppServerTurnSteerParams) {
      return client.rpc<AppServerTurnSteerResponse>('turn/steer', params);
    },

    turnInterrupt(threadId: string, turnId: string) {
      return client.rpc<AppServerTurnInterruptResponse>('turn/interrupt', { threadId, turnId });
    },

    threadFork(params: AppServerThreadForkParams) {
      return client.rpc<AppServerThreadForkResponse>('thread/fork', params);
    },

    threadArchive(threadId: string) {
      return client.rpc<AppServerThreadArchiveResponse>('thread/archive', { threadId });
    },

    threadSetName(threadId: string, name: string) {
      return client.rpc<AppServerThreadSetNameResponse>('thread/name/set', { threadId, name });
    },

    threadUnarchive(threadId: string) {
      return client.rpc<AppServerThreadUnarchiveResponse>('thread/unarchive', { threadId });
    },

    threadSectionList(params: ThreadSectionListParams) {
      return client.rpc<ThreadSectionListResponse>('threadSection/list', params);
    },

    threadSectionCreate(params: ThreadSectionCreateParams) {
      return client.rpc<ThreadSectionCreateResponse>('threadSection/create', params);
    },

    threadSectionMove(params: ThreadSectionMoveParams) {
      return client.rpc<ThreadSectionMoveResponse>('thread/section/move', params);
    },

    threadCompactStart(threadId: string) {
      return client.rpc<AppServerThreadCompactStartResponse>('thread/compact/start', { threadId });
    },

    threadRevert(threadId: string, beforeTurnId: string) {
      return client.rpc<AppServerThreadRevertResponse>('thread/revert', { threadId, beforeTurnId });
    },

    threadQueueAdd(params: AppServerThreadQueueAddParams) {
      return client.rpc<AppServerThreadQueueAddResponse>('thread/queue/add', params);
    },

    threadQueueList(params: AppServerThreadQueueListParams) {
      return client.rpc<AppServerThreadQueueListResponse>('thread/queue/list', params);
    },

    threadQueueUpdate(params: AppServerThreadQueueUpdateParams) {
      return client.rpc<AppServerThreadQueueUpdateResponse>('thread/queue/update', params);
    },

    threadQueueDelete(params: AppServerThreadQueueDeleteParams) {
      return client.rpc<AppServerThreadQueueDeleteResponse>('thread/queue/delete', params);
    },

    threadQueueReorder(params: AppServerThreadQueueReorderParams) {
      return client.rpc<AppServerThreadQueueReorderResponse>('thread/queue/reorder', params);
    },

    threadQueueStart(params: AppServerThreadQueueStartParams) {
      return client.rpc<AppServerThreadQueueStartResponse>('thread/queue/start', params);
    },

    threadBackgroundTerminalsClean(threadId: string) {
      return client.rpc<ThreadBackgroundTerminalsCleanResponse>(
        'thread/backgroundTerminals/clean',
        { threadId },
      );
    },

    threadBackgroundTerminalsList(params: ThreadBackgroundTerminalsListParams) {
      return client.rpc<ThreadBackgroundTerminalsListResponse>(
        'thread/backgroundTerminals/list',
        params,
      );
    },

    threadBackgroundTerminalsTerminate(threadId: string, processId: string) {
      return client.rpc<AppServerThreadBackgroundTerminalsTerminateResponse>(
        'thread/backgroundTerminals/terminate',
        { threadId, processId },
      );
    },

    collaborationModeList() {
      return client.rpc<CollaborationModeListResponse>('collaborationMode/list', {});
    },

    threadUnsubscribe(threadId: string) {
      return client.rpc<AppServerThreadUnsubscribeResponse>('thread/unsubscribe', { threadId });
    },

    threadRealtimeStart(threadId: string) {
      return client.rpc<ThreadRealtimeStartResponse>('thread/realtime/start', { threadId });
    },

    threadRealtimeAppendText(threadId: string, text: string) {
      return client.rpc<ThreadRealtimeAppendTextResponse>('thread/realtime/appendText', {
        threadId,
        text,
      });
    },

    threadRealtimeStop(threadId: string) {
      return client.rpc<ThreadRealtimeStopResponse>('thread/realtime/stop', { threadId });
    },
  };
}

export type ThreadApi = ReturnType<typeof createThreadApi>;
