import { expect, it } from 'vitest';
import { composerAccess, needsOpenAiCredentialCheck, type ComposerModelSnapshot } from './chatAccess';

function selection(providerId: string): ComposerModelSnapshot {
  return { type: 'ready', threadId: null, providerId };
}

it.each(['deepseek', 'anthropic', 'custom', 'openai-api'])(
  '%s 不依赖内置 OpenAI 账号状态',
  (providerId) => {
    const model = selection(providerId);
    expect(needsOpenAiCredentialCheck(model)).toBe(false);
    expect(composerAccess(model, { type: 'required' })).toBe('available');
  },
);

it('选择内置 OpenAI 时等待真实凭据状态，区分缺失和读取失败', () => {
  const model = selection('openai');
  expect(needsOpenAiCredentialCheck(model)).toBe(true);
  expect(composerAccess(model, { type: 'checking' })).toBe('checking');
  expect(composerAccess(model, { type: 'required' })).toBe('accountRequired');
  expect(composerAccess(model, { type: 'failed' })).toBe('authCheckFailed');
  expect(composerAccess(model, { type: 'chatgpt', email: null, planType: 'plus' })).toBe('available');
});

it('只有宿主确认使用 API Key 时，内置连接才能以该方式发送', () => {
  expect(composerAccess(selection('openai'), { type: 'apiKey' })).toBe('available');
});

it('未确定模型或读取模型失败时不开放发送', () => {
  expect(composerAccess(null, { type: 'apiKey' })).toBe('checking');
  expect(composerAccess({ type: 'unavailable', threadId: null }, { type: 'apiKey' })).toBe('modelUnavailable');
});
