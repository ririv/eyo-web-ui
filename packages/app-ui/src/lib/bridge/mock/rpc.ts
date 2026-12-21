export type MockNotify = (method: string, params: Record<string, unknown>) => void;
type MockRpcParams = Record<string, unknown> | undefined;
type MockRpcHandler = (params: MockRpcParams, method: string) => unknown;
type MockRpcName = string | readonly string[] | { prefix: string };
type MockRpcRoute = readonly [MockRpcName, MockRpcHandler];

export function mockRpcRoutes(routes: readonly MockRpcRoute[]): readonly MockRpcRoute[] {
  return routes;
}

/** 保留精确方法与命名空间的声明顺序；方法可正常返回 undefined。 */
export class MockRpcRouter {
  private readonly methods = new Map<string, MockRpcHandler>();
  private readonly namespaces: Array<readonly [string, MockRpcHandler]> = [];

  constructor(groups: readonly (readonly MockRpcRoute[])[]) {
    for (const group of groups) {
      for (const [name, handler] of group) {
        if (typeof name === 'object' && 'prefix' in name) {
          this.namespaces.push([name.prefix, handler]);
        } else {
          for (const key of typeof name === 'string' ? [name] : name) {
            if (this.methods.has(key)) throw new Error('重复的 Mock RPC 方法：' + key);
            this.methods.set(key, handler);
          }
        }
      }
    }
  }

  find(method: string): MockRpcHandler | undefined {
    return (
      this.methods.get(method) ?? this.namespaces.find(([prefix]) => method.startsWith(prefix))?.[1]
    );
  }
}

export function mockStringParam(params: Record<string, unknown> | undefined, name: string): string {
  const value = params?.[name];
  if (typeof value !== 'string') throw new TypeError(`Mock 参数 ${name} 必须是字符串`);
  return value;
}
