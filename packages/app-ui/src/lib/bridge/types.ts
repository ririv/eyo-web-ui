import type {
  AppServerMcpServerElicitationRequestResponse,
  AppServerThreadResumeResponse,
} from '@ririv/codex-api';
import type { ApprovalKind } from '@ririv/agent-ui';
import type { MockAction } from './mock/actions';
import type { ThreadSearchParams } from '@ririv/codex-api/generated/v2/ThreadSearchParams';
import type { ThreadSearchPartial, ThreadSearchRequest } from '$lib/appServer/runtime/thread-search';

export interface NativeBridge {
  sendMessage(threadId: string, text: string): void;
  approveCommand(
    threadId: string,
    id: string,
    kind: ApprovalKind,
    actionId?: string,
  ): void;
  denyCommand(threadId: string, id: string, kind: ApprovalKind): void;
  listLoadedSessions(): Promise<string[]>;
  loadSession(
    threadId: string,
  ): Promise<AppServerThreadResumeResponse | undefined>;
  createNewSession(path?: string): Promise<unknown>;
  loadUserEnv(): Promise<Record<string, string>>;
  respondUserInput(
    threadId: string,
    id: string,
    responseJson: string,
    resolution: 'answered' | 'cancelled',
  ): void;
  resolveElicitation(
    threadId: string,
    requestId: string,
    decision: 'accept' | 'decline' | 'cancel',
    content?: AppServerMcpServerElicitationRequestResponse['content'],
    meta?: AppServerMcpServerElicitationRequestResponse['_meta'],
  ): void;
  supportsSystemDirectoryPicker(): boolean;
  pickDirectory(): Promise<string | null>;
  startThreadSearch(params: ThreadSearchParams, onPartial: ThreadSearchPartial): ThreadSearchRequest;
  callV2<TResponse = unknown>(
    method: string,
    params?: Record<string, unknown>,
  ): Promise<TResponse>;
  debugTrigger?(action: MockAction, payload?: unknown): void;
}
