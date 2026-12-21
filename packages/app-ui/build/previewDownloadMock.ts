import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import type { Plugin } from 'vite';
import { SLOW_OFFICE_FIXTURE_PATH } from '../src/lib/bridge/mock/files/downloadFixture';

/** 开发服务器只分段发送一份内置测试文件，不连接真实远程机器。 */
export function previewDownloadMock(): Plugin {
  return {
    name: 'preview-download-mock',
    configureServer(server) {
      server.middlewares.use(SLOW_OFFICE_FIXTURE_PATH, async (request, response, next) => {
        if (request.method !== 'GET' || (request.url !== '/' && request.url !== '')) return next();
        try {
          const fixture = await readFile(new URL('../src/lib/bridge/mock/assets/preview.docx', import.meta.url));
          response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
          response.setHeader('Content-Length', fixture.byteLength);
          response.setHeader('Cache-Control', 'no-store');
          response.flushHeaders();
          for (let i = 0; i < fixture.byteLength; i += 4096) {
            await delay(300);
            if (response.destroyed) return;
            response.write(fixture.subarray(i, i + 4096));
          }
          response.end();
        } catch (error) {
          next(error);
        }
      });
    },
  };
}
