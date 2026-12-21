import { Context, type Fiber } from '@deepseek-ai/cordis';
import type { NodePluginPackageSource, NodePluginRuntimeState } from './types';

type InstalledPlugin = Readonly<{ version: string; fiber: Fiber }>;
type RuntimeListener = () => void;

export class NodePluginRuntime {
  readonly context = new Context();

  private readonly installed = new Map<string, InstalledPlugin>();
  private readonly states = new Map<string, NodePluginRuntimeState>();
  private readonly listeners = new Set<RuntimeListener>();
  private disposed = false;

  async install<Module>(source: NodePluginPackageSource<Module>): Promise<void> {
    const { name, version } = source.package;
    this.assertCanInstall(name);
    this.setState(name, { type: 'activating', version });
    let fiber: Fiber | null = null;
    try {
      const module = await source.load();
      const activation = source.adapt(module);
      fiber = this.context.plugin({ name, apply: activation.apply });
      await fiber.await();
      this.installed.set(name, { version, fiber });
      this.setState(name, { type: 'active', version });
    } catch (error) {
      const normalized = error instanceof Error ? error : new Error(String(error));
      await fiber?.dispose();
      this.setState(name, { type: 'failed', version, error: normalized });
      throw normalized;
    }
  }

  async uninstall(name: string): Promise<void> {
    this.assertActive();
    const installed = this.installed.get(name);
    if (!installed) throw new Error(`Node 插件尚未启用：${name}`);
    this.setState(name, { type: 'deactivating', version: installed.version });
    await installed.fiber.dispose();
    this.installed.delete(name);
    this.setState(name, { type: 'inactive' });
  }

  getState(name: string): NodePluginRuntimeState {
    return this.states.get(name) ?? { type: 'inactive' };
  }

  subscribe(listener: RuntimeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    await this.context.fiber.dispose();
    this.installed.clear();
    this.states.clear();
    this.notify();
  }

  private setState(name: string, state: NodePluginRuntimeState): void {
    this.states.set(name, state);
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('Node 插件运行时已经销毁');
  }

  private assertCanInstall(name: string): void {
    this.assertActive();
    const currentState = this.states.get(name);
    if (
      this.installed.has(name) ||
      (currentState && currentState.type !== 'inactive' && currentState.type !== 'failed')
    ) {
      throw new Error(`Node 插件已经存在：${name}`);
    }
  }
}
