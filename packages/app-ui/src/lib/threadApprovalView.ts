import { SvelteMap } from 'svelte/reactivity';

/** 同时观察主界面与浮窗，且只接纳当前会话订阅的最后一次读取。 */
export class ThreadApprovalView<T> {
  private readonly requests = new SvelteMap<string, T | null>();
  private readonly versions = new Map<string, number>();
  private sequence = 0;
  private primary: string | null = null;

  focus(primary: string | null, floating: string | null): string[] {
    this.primary = primary;
    const targets = new Set([primary, floating].filter((id) => id !== null));
    for (const thread of this.requests.keys()) {
      if (targets.has(thread)) continue;
      this.requests.delete(thread);
      this.versions.delete(thread);
    }
    const newThreads: string[] = [];
    for (const thread of targets) {
      if (this.requests.has(thread)) continue;
      this.requests.set(thread, null);
      newThreads.push(thread);
    }
    return newThreads;
  }

  get pending() { return this.pendingFor(this.primary); }

  pendingFor(thread: string | null): T | null {
    return thread === null ? null : (this.requests.get(thread) ?? null);
  }

  threads(thread?: string): string[] {
    if (thread !== undefined) return this.requests.has(thread) ? [thread] : [];
    return [...this.requests.keys()];
  }

  startRead(thread: string): number {
    const version = ++this.sequence;
    this.versions.set(thread, version);
    return version;
  }

  publish(thread: string, version: number, pending: T | null): boolean {
    if (this.versions.get(thread) !== version) return false;
    this.requests.set(thread, pending);
    return true;
  }
}
