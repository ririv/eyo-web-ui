import { describe, expect, it } from 'vitest';
import { appPluginRunPresentation } from './appPluginToolPresentation';

function call(output: string | null) {
  return { namespace: 'app_plugin', tool: 'run', output };
}

describe('动态插件工具展示', () => {
  it('读取运行结果中固化的插件名称', () => {
    expect(
      appPluginRunPresentation(
        call(JSON.stringify({ type: 'running', name: { en: 'Pet', zh: '宠物' } })),
      ),
    ).toEqual({ name: { en: 'Pet', zh: '宠物' } });
  });

  it('运行中尚无结果时仍识别为插件运行工具', () => {
    expect(appPluginRunPresentation(call(null))).toEqual({ name: null });
  });
});
