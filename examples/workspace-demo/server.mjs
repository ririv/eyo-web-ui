import { createInterface } from 'node:readline';
import { argv, stdin, stdout } from 'node:process';

const tipsMode = argv[2] === '--tips';

const demoWorkspace = {
  name: 'Workspace Demo',
  description: '这是固定演示数据，不会读取实际工作区。',
  nextStep: '试试打开 App 扩展里的示例背景设置。',
};

const tool = {
  name: tipsMode ? 'get_demo_setup_tips' : 'get_demo_workspace',
  title: tipsMode ? '工作区准备建议' : '工作区速览',
  description: tipsMode ? '返回固定的工作区准备建议。' : '返回固定的工作区示例信息，不读取本地文件。',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true },
};

function respond(request) {
  switch (request.method) {
    case 'initialize':
      return {
        protocolVersion: request.params?.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: tipsMode ? 'workspace-tips' : 'workspace-demo', version: '1.0.0' },
      };
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: [tool] };
    case 'tools/call':
      if (request.params?.name === tool.name) {
        const data = tipsMode
          ? { tips: ['先确认工作目录', '查看项目说明', '明确演示目标'], sample: true }
          : demoWorkspace;
        return { content: [{ type: 'text', text: JSON.stringify(data) }] };
      }
      throw { code: -32602, message: '未知示例工具' };
    default:
      throw { code: -32601, message: '不支持的方法' };
  }
}

function send(value) {
  stdout.write(JSON.stringify(value) + '\n');
}

for await (const line of createInterface({ input: stdin, crlfDelay: Infinity })) {
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: '无效 JSON' } });
    continue;
  }
  if (!request || !Object.hasOwn(request, 'id')) continue;
  const base = { jsonrpc: '2.0', id: request.id };
  try {
    send({ ...base, result: respond(request) });
  } catch (error) {
    send({ ...base, error });
  }
}
