import { expect, it } from 'vitest';
import { ExecStatus, type ClientToolCall, type JsonValue } from '../../../model/index.js';
import { formatRawToolArguments } from './arguments.js';
import { clientToolArguments } from './clientToolArguments.js';

function displayed(namespace: string, tool: string, args: JsonValue) {
  const call: ClientToolCall = {
    id: 'call', namespace, tool, status: ExecStatus.Success, output: null,
    imageUrls: [], durationMs: null, presentation: { type: 'generic', arguments: args },
  };
  return JSON.parse(formatRawToolArguments(clientToolArguments(call)!));
}

it('远程连接参数由宿主决定，前端不按字段名替换内容', () => {
  const args = {
    host: 'demo.internal',
    user: 'alice',
    authentication: { type: 'password', password: 'secret' },
    hostKeyVerification: { type: 'knownHostsFile', path: '/private/known_hosts' },
    command: ['demo-app', '--token=secret'],
  };
  expect(displayed('wayland_display', 'remote_open', args)).toEqual(args);
});

it('客户端浏览器与手机操控参数原样展示', () => {
  expect(displayed('in_app_browser', 'dom', { action: 'fill', text: '示例', timeoutMs: 20 }))
    .toEqual({ action: 'fill', text: '示例', timeoutMs: 20 });
  expect(displayed('android_screen', 'touch', { x: 0.25, y: 0.75 })).toEqual({ x: 0.25, y: 0.75 });
});
