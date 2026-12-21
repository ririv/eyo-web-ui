import { randomId } from '@ririv/shared-kit';
import type { AppServerQueuedSubmission, AppServerUserInput } from '@ririv/codex-api';
import { mockRpcRoutes, mockStringParam } from '../rpc';

export class MockQueue {
  private queuedSubmissions = new Map<string, AppServerQueuedSubmission[]>();

  private threadQueue(threadId: string) {
    const existing = this.queuedSubmissions.get(threadId);
    if (existing) return existing;
    const created: AppServerQueuedSubmission[] = [];
    this.queuedSubmissions.set(threadId, created);
    return created;
  }

  private threadQueueAdd(params: Record<string, unknown>) {
    const threadId = mockStringParam(params, 'threadId');
    const queuedSubmission: AppServerQueuedSubmission = {
      responsesapiClientMetadata: null,
      id: randomId(),
      input: (params.input ?? []) as AppServerUserInput[],
      clientUserMessageId: mockStringParam(params, 'clientUserMessageId'),
    };
    this.threadQueue(threadId).push(queuedSubmission);
    return { queuedSubmission };
  }

  private threadQueueList(params: Record<string, unknown>) {
    const threadId = mockStringParam(params, 'threadId');
    return { data: structuredClone(this.threadQueue(threadId)), nextCursor: null };
  }

  private threadQueueUpdate(params: Record<string, unknown>) {
    const threadId = mockStringParam(params, 'threadId');
    const queuedSubmissionId = mockStringParam(params, 'queuedSubmissionId');
    const queue = this.threadQueue(threadId);
    const index = queue.findIndex((entry) => entry.id === queuedSubmissionId);
    if (index === -1) {
      throw new Error(`Queued submission not found: ${queuedSubmissionId}`);
    }
    const queuedSubmission: AppServerQueuedSubmission = {
      ...queue[index],
      input: (params.input ?? []) as AppServerUserInput[],
    };
    queue[index] = queuedSubmission;
    return { queuedSubmission: structuredClone(queuedSubmission) };
  }

  private threadQueueReorder(params: Record<string, unknown>) {
    const threadId = mockStringParam(params, 'threadId');
    const queuedSubmissionIds = (params.queuedSubmissionIds ?? []) as string[];
    const queue = this.threadQueue(threadId);
    const entriesById = new Map(queue.map((entry) => [entry.id, entry]));
    if (
      queuedSubmissionIds.length !== queue.length ||
      new Set(queuedSubmissionIds).size !== queue.length ||
      queuedSubmissionIds.some((id) => !entriesById.has(id))
    ) {
      throw new Error('Queued submission order must contain every queued submission exactly once');
    }
    queue.splice(0, queue.length, ...queuedSubmissionIds.map((id) => entriesById.get(id)!));
    return {};
  }

  private threadQueueDelete(params: Record<string, unknown>) {
    const threadId = mockStringParam(params, 'threadId');
    const queuedSubmissionId = mockStringParam(params, 'queuedSubmissionId');
    const queue = this.threadQueue(threadId);
    const index = queue.findIndex((entry) => entry.id === queuedSubmissionId);
    if (index === -1) return { deleted: false };
    queue.splice(index, 1);
    return { deleted: true };
  }

  readonly rpc = mockRpcRoutes([
    [
      'thread/queue/add',
      (params) => {
        return this.threadQueueAdd(params ?? {});
      },
    ],
    [
      'thread/queue/list',
      (params) => {
        return this.threadQueueList(params ?? {});
      },
    ],
    [
      'thread/queue/update',
      (params) => {
        return this.threadQueueUpdate(params ?? {});
      },
    ],
    [
      'thread/queue/reorder',
      (params) => {
        return this.threadQueueReorder(params ?? {});
      },
    ],
    [
      'thread/queue/delete',
      (params) => {
        return this.threadQueueDelete(params ?? {});
      },
    ],
  ]);
}
