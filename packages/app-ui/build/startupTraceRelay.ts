import type { Plugin } from 'vite';
import {
  parseStartupTraceSnapshot,
  STARTUP_TRACE_RELAY_EVENT,
  STARTUP_TRACE_RELAY_REQUEST,
  STARTUP_TRACE_RELAY_READY,
  STARTUP_TRACE_RELAY_PATH,
  type StartupTraceSnapshot,
} from '../src/lib/startup/startupTraceProtocol.ts';

export const STARTUP_TRACE_PAGE_LIMIT = 8;

/** 开发服务只保留最近八份页面快照，每份最多一百条，停止服务即释放。 */
export function createStartupTraceRelay() {
  const pages = new Map<number, StartupTraceSnapshot>();
  return {
    receive(value: unknown) {
      const snapshot = parseStartupTraceSnapshot(value);
      pages.delete(snapshot.pageStartedAt);
      pages.set(snapshot.pageStartedAt, snapshot);
      if (pages.size > STARTUP_TRACE_PAGE_LIMIT) pages.delete(pages.keys().next().value!);
    },
    read: () => [...pages.values()],
  };
}

/** 仅开发态通过现有 HMR 连接收集启动追踪，读取端口不暴露给局域网。 */
export function startupTraceRelay(): Plugin {
  return {
    name: 'startup-trace-relay',
    apply: 'serve',
    configureServer(server) {
      const relay = createStartupTraceRelay();
      server.ws.on(STARTUP_TRACE_RELAY_EVENT, (data: unknown) => {
        try { relay.receive(data); }
        catch { server.config.logger.warn('[StartupTrace] 拒绝了无效的启动追踪快照'); }
      });
      server.ws.on(STARTUP_TRACE_RELAY_REQUEST, (_data: unknown, client) => {
        client.send(STARTUP_TRACE_RELAY_READY);
      });
      server.middlewares.use(STARTUP_TRACE_RELAY_PATH, (request, response) => {
        const remote = request.socket.remoteAddress;
        if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote ?? '') ||
            request.headers['sec-fetch-site'] === 'cross-site' || request.headers.origin) {
          response.statusCode = 403;
          response.end();
          return;
        }
        if (request.method !== 'GET') {
          response.statusCode = 405;
          response.setHeader('Allow', 'GET');
          response.end();
          return;
        }
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.setHeader('Cache-Control', 'no-store');
        response.end(JSON.stringify({ pages: relay.read() }));
      });
    },
  };
}
