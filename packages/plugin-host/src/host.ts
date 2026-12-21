import { createActivatableNodePluginSource } from './moduleSource';
import { loadNodePluginPackage } from './packageLoader';
import { NodePluginRuntime } from './runtime';
import type { NodePluginPackageLoadResult, NodePluginRuntimeState } from './types';

export class NodePluginHost {
  readonly runtime = new NodePluginRuntime();

  async enable(rootPath: string): Promise<NodePluginPackageLoadResult> {
    const packageResult = await loadNodePluginPackage(rootPath);
    if (packageResult.type === 'invalid') return packageResult;
    await this.runtime.install(createActivatableNodePluginSource(packageResult.package));
    return packageResult;
  }

  async disable(name: string): Promise<void> {
    await this.runtime.uninstall(name);
  }

  getState(name: string): NodePluginRuntimeState {
    return this.runtime.getState(name);
  }

  async dispose(): Promise<void> {
    await this.runtime.dispose();
  }
}
