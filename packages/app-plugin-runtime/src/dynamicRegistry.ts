import { randomId } from '@ririv/shared-kit';
import type {
  DynamicClientPackage,
  DynamicPluginDefineRequest,
  DynamicPluginAsset,
  DynamicPluginState,
  DynamicPluginRegistrySnapshot,
  DynamicPluginView,
} from './dynamicTypes';

type DynamicPluginRecord = {
  pluginId: string;
  ownerThreadId: string;
  name: DynamicClientPackage['name'];
  purpose: DynamicClientPackage['purpose'];
  appearance: DynamicClientPackage['appearance'];
  packages: Map<string, DynamicClientPackage>;
  state: DynamicPluginState;
};

type DynamicPluginIdFactory = (prefix: string) => string;
type DynamicPluginRegistryListener = (
  snapshot: DynamicPluginRegistrySnapshot,
) => void | Promise<void>;

function defaultPluginIdFactory(prefix: string): string {
  return `${prefix}-${randomId().slice(0, 8)}`;
}

function assertPrefix(prefix: string): void {
  if (!/^[a-z][a-z0-9-]{2,15}$/.test(prefix)) {
    throw new Error('动态插件前缀必须是 3 至 16 位小写英文、数字或连字符，并以字母开头');
  }
}

function validatedAsset(asset: DynamicPluginAsset): DynamicPluginAsset {
  if (
    !asset.path.startsWith('./assets/') ||
    asset.path.includes('\\') ||
    asset.path
      .slice(2)
      .split('/')
      .some((segment) => segment === '' || segment === '.' || segment === '..')
  ) {
    throw new Error(`动态插件资源路径无效：${asset.path}`);
  }
  if (!/^[\w.+-]+\/[\w.+-]+$/.test(asset.mediaType)) {
    throw new Error(`动态插件资源媒体类型无效：${asset.mediaType}`);
  }
  if (asset.encoding !== 'utf8' && asset.encoding !== 'base64') {
    throw new Error(`动态插件资源编码无效：${String(asset.encoding)}`);
  }
  if (asset.content.length === 0) throw new Error(`动态插件资源内容为空：${asset.path}`);
  if (
    asset.encoding === 'base64' &&
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(asset.content)
  ) {
    throw new Error(`动态插件资源不是有效 base64：${asset.path}`);
  }
  return Object.freeze({ ...asset });
}

function currentPackageId(state: DynamicPluginState): string | null {
  switch (state.type) {
    case 'defined':
      return null;
    case 'awaitingApproval':
    case 'failed':
      return state.currentPackageId;
    case 'running':
      return state.currentPackageId;
    case 'stopped':
      return state.lastPackageId;
  }
}

export class DynamicPluginRegistry {
  private readonly records = new Map<string, DynamicPluginRecord>();
  private readonly listeners = new Set<DynamicPluginRegistryListener>();
  private changeQueue: Promise<void> = Promise.resolve();
  private changeError: Error | null = null;

  constructor(private readonly createPluginId: DynamicPluginIdFactory = defaultPluginIdFactory) {}

  define(request: DynamicPluginDefineRequest): DynamicClientPackage {
    const record =
      request.plugin.type === 'new'
        ? this.createRecord(request)
        : this.getOwnedRecord(request.ownerThreadId, request.plugin.pluginId);

    if (record.state.type === 'awaitingApproval') {
      throw new Error(`动态插件正在等待审批：${record.pluginId}`);
    }

    const packageId = `${record.pluginId}@${record.packages.size + 1}`;
    const assetPaths = new Set<string>();
    const assets = (request.assets ?? []).map((asset) => {
      const validated = validatedAsset(asset);
      if (assetPaths.has(validated.path))
        throw new Error(`动态插件资源路径重复：${validated.path}`);
      assetPaths.add(validated.path);
      return validated;
    });
    const pkg: DynamicClientPackage = Object.freeze({
      pluginId: record.pluginId,
      packageId,
      ownerThreadId: record.ownerThreadId,
      name: Object.freeze({ ...request.name }),
      purpose: Object.freeze({ ...request.purpose }),
      appearance: Object.freeze({ ...request.appearance }),
      capabilities: Object.freeze([...request.capabilities]),
      code: Object.freeze({ ...request.code }),
      assets: Object.freeze(assets),
      createdAt: Date.now(),
    });

    record.name = pkg.name;
    record.purpose = pkg.purpose;
    record.appearance = pkg.appearance;
    record.packages.set(packageId, pkg);
    switch (record.state.type) {
      case 'running':
        record.state = {
          type: 'running',
          currentPackageId: record.state.currentPackageId,
          latestPackageId: packageId,
        };
        break;
      case 'defined':
      case 'stopped':
      case 'failed':
        record.state = { type: 'defined', targetPackageId: packageId };
        break;
    }
    this.changed();
    return pkg;
  }

  subscribe(listener: DynamicPluginRegistryListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async flush(): Promise<void> {
    await this.changeQueue;
    if (this.changeError) throw this.changeError;
  }

  snapshot(): DynamicPluginRegistrySnapshot {
    return {
      format: 'app.dynamic-plugin-registry',
      version: 2,
      records: [...this.records.values()].map((record) => ({
        pluginId: record.pluginId,
        ownerThreadId: record.ownerThreadId,
        name: record.name,
        purpose: record.purpose,
        appearance: record.appearance,
        packages: [...record.packages.values()],
        state: record.state,
      })),
    };
  }

  restore(snapshot: DynamicPluginRegistrySnapshot): void {
    if (snapshot.format !== 'app.dynamic-plugin-registry' || snapshot.version !== 2) {
      throw new Error('动态插件注册表格式不受支持');
    }
    const records = new Map<string, DynamicPluginRecord>();
    for (const source of snapshot.records) {
      if (records.has(source.pluginId))
        throw new Error(`动态插件注册表 ID 重复：${source.pluginId}`);
      const packages = new Map<string, DynamicClientPackage>();
      for (const pkg of source.packages) {
        if (pkg.pluginId !== source.pluginId || pkg.ownerThreadId !== source.ownerThreadId) {
          throw new Error(`动态插件注册表 Package 归属无效：${pkg.packageId}`);
        }
        if (packages.has(pkg.packageId)) {
          throw new Error(`动态插件注册表 Package 重复：${pkg.packageId}`);
        }
        if (
          pkg.code.type !== 'client' ||
          !Object.keys(pkg.code).every((key) => key === 'type' || key === 'client') ||
          typeof pkg.code.client !== 'string'
        ) {
          throw new Error(`动态插件仅支持 Client 入口：${pkg.packageId}`);
        }
        packages.set(
          pkg.packageId,
          Object.freeze({
            ...pkg,
            name: Object.freeze({ ...pkg.name }),
            purpose: Object.freeze({ ...pkg.purpose }),
            appearance: Object.freeze({ ...pkg.appearance }),
            code: Object.freeze({ ...pkg.code }),
            assets: Object.freeze(pkg.assets.map(validatedAsset)),
          }),
        );
      }
      if (packages.size === 0) throw new Error(`动态插件注册表没有 Package：${source.pluginId}`);
      const state = this.restoredState(source.state, packages);
      records.set(source.pluginId, {
        pluginId: source.pluginId,
        ownerThreadId: source.ownerThreadId,
        name: Object.freeze({ ...source.name }),
        purpose: Object.freeze({ ...source.purpose }),
        appearance: Object.freeze({ ...source.appearance }),
        packages,
        state,
      });
    }
    this.records.clear();
    for (const [pluginId, record] of records) this.records.set(pluginId, record);
  }

  getOwnedPackage(
    ownerThreadId: string,
    pluginId: string,
    packageId: string,
  ): DynamicClientPackage {
    const record = this.getOwnedRecord(ownerThreadId, pluginId);
    const pkg = record.packages.get(packageId);
    if (!pkg) throw new Error(`动态插件 Package 不存在：${pluginId}:${packageId}`);
    return pkg;
  }

  getOwned(ownerThreadId: string, pluginId: string): DynamicPluginView {
    return this.toView(this.getOwnedRecord(ownerThreadId, pluginId));
  }

  listOwned(ownerThreadId: string): DynamicPluginView[] {
    return [...this.records.values()]
      .filter((record) => record.ownerThreadId === ownerThreadId)
      .map((record) => this.toView(record));
  }

  markAwaitingApproval(ownerThreadId: string, pluginId: string, targetPackageId: string): void {
    const record = this.getOwnedRecord(ownerThreadId, pluginId);
    if (!record.packages.has(targetPackageId)) {
      throw new Error(`动态插件 Package 不存在：${pluginId}:${targetPackageId}`);
    }
    record.state = {
      type: 'awaitingApproval',
      currentPackageId: currentPackageId(record.state),
      targetPackageId,
    };
    this.changed();
  }

  cancelAwaitingApproval(ownerThreadId: string, pluginId: string, targetPackageId: string): void {
    const record = this.getOwnedRecord(ownerThreadId, pluginId);
    if (
      record.state.type !== 'awaitingApproval' ||
      record.state.targetPackageId !== targetPackageId
    ) {
      throw new Error(`动态插件不在指定 Package 的等待审批状态：${pluginId}:${targetPackageId}`);
    }
    record.state = record.state.currentPackageId
      ? {
          type: 'running',
          currentPackageId: record.state.currentPackageId,
          latestPackageId: [...record.packages.keys()].at(-1) ?? targetPackageId,
        }
      : { type: 'defined', targetPackageId };
    this.changed();
  }

  markRunning(ownerThreadId: string, pluginId: string, packageId: string): void {
    const record = this.getOwnedRecord(ownerThreadId, pluginId);
    record.state = {
      type: 'running',
      currentPackageId: packageId,
      latestPackageId: [...record.packages.keys()].at(-1) ?? packageId,
    };
    this.changed();
  }

  markStopped(ownerThreadId: string, pluginId: string, lastPackageId: string | null): void {
    const record = this.getOwnedRecord(ownerThreadId, pluginId);
    record.state = { type: 'stopped', lastPackageId };
    this.changed();
  }

  markFailed(
    ownerThreadId: string,
    pluginId: string,
    currentId: string | null,
    targetPackageId: string,
    error: Error,
  ): void {
    const record = this.getOwnedRecord(ownerThreadId, pluginId);
    record.state = {
      type: 'failed',
      currentPackageId: currentId,
      targetPackageId,
      error,
    };
    this.changed();
  }

  remove(ownerThreadId: string, pluginId: string): void {
    this.getOwnedRecord(ownerThreadId, pluginId);
    this.records.delete(pluginId);
    this.changed();
  }

  private restoredState(
    state: DynamicPluginState,
    packages: ReadonlyMap<string, DynamicClientPackage>,
  ): DynamicPluginState {
    const assertPackage = (packageId: string): string => {
      if (!packages.has(packageId))
        throw new Error(`动态插件注册表状态引用未知 Package：${packageId}`);
      return packageId;
    };
    switch (state.type) {
      case 'defined':
        return { type: 'defined', targetPackageId: assertPackage(state.targetPackageId) };
      case 'stopped':
        return {
          type: 'stopped',
          lastPackageId: state.lastPackageId === null ? null : assertPackage(state.lastPackageId),
        };
      case 'running':
        return { type: 'stopped', lastPackageId: assertPackage(state.currentPackageId) };
      case 'awaitingApproval':
      case 'failed':
        return state.currentPackageId === null
          ? { type: 'defined', targetPackageId: assertPackage(state.targetPackageId) }
          : { type: 'stopped', lastPackageId: assertPackage(state.currentPackageId) };
    }
  }

  private changed(): void {
    if (this.listeners.size === 0) return;
    const snapshot = this.snapshot();
    const listeners = [...this.listeners];
    this.changeQueue = this.changeQueue
      .catch(() => undefined)
      .then(async () => {
        for (const listener of listeners) await listener(snapshot);
        this.changeError = null;
      })
      .catch((error: unknown) => {
        this.changeError = error instanceof Error ? error : new Error(String(error));
      });
  }

  private createRecord(request: DynamicPluginDefineRequest): DynamicPluginRecord {
    if (request.plugin.type !== 'new') throw new Error('动态插件选择状态无效');
    assertPrefix(request.plugin.prefix);
    const pluginId = this.createPluginId(request.plugin.prefix);
    if (this.records.has(pluginId)) throw new Error(`动态插件 ID 重复：${pluginId}`);

    const record: DynamicPluginRecord = {
      pluginId,
      ownerThreadId: request.ownerThreadId,
      name: request.name,
      purpose: request.purpose,
      appearance: request.appearance,
      packages: new Map(),
      state: { type: 'stopped', lastPackageId: null },
    };
    this.records.set(pluginId, record);
    return record;
  }

  private getOwnedRecord(ownerThreadId: string, pluginId: string): DynamicPluginRecord {
    const record = this.records.get(pluginId);
    if (!record) throw new Error(`动态插件不存在：${pluginId}`);
    if (record.ownerThreadId !== ownerThreadId) {
      throw new Error(`动态插件不属于当前会话：${pluginId}`);
    }
    return record;
  }

  private toView(record: DynamicPluginRecord): DynamicPluginView {
    return {
      pluginId: record.pluginId,
      ownerThreadId: record.ownerThreadId,
      name: record.name,
      purpose: record.purpose,
      appearance: record.appearance,
      packageIds: [...record.packages.keys()],
      state: record.state,
    };
  }
}
