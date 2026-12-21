import { expect, it } from 'vitest';
import type { PendingElicitation } from '../model/interactions.js';
import { encodeElicitation, isElicitationFormValid } from './interactionForms.js';

const pending: PendingElicitation = {
  serverName: 'mock-export',
  requestId: 'form',
  message: '导出预览',
  mode: 'form',
  schema: {
    type: 'object',
    required: ['filename', 'format', 'copies', 'sections', 'notify'],
    properties: {
      filename: { type: 'string' },
      format: { type: 'string', enum: ['markdown', 'pdf'] },
      copies: { type: 'integer' },
      sections: { type: 'array', items: { anyOf: [{ const: 'summary', title: '摘要' }] } },
      notify: { type: 'boolean' },
    },
  },
};
const valid = { filename: 'report', format: 'pdf', copies: '0', sections: ['summary'] };

it.each([
  { filename: '   ' },
  { format: '' },
  { copies: '' },
  { copies: '1.5' },
  { copies: '1e999' },
  { sections: [] },
])('缺少必填答案或数字无效时无法生成回执：%j', (invalid) => {
  const values = { ...valid, ...invalid };
  expect(isElicitationFormValid(pending, values)).toBe(false);
  expect(() => encodeElicitation(pending, values)).toThrow();
});

it('数值零和关闭的必填开关都是有效答案', () => {
  expect(isElicitationFormValid(pending, valid)).toBe(true);
  expect(encodeElicitation(pending, valid)).toEqual({
    ...valid,
    copies: 0,
    notify: false,
  });
});

it('链接授权不要求表单值', () => {
  expect(encodeElicitation({ ...pending, mode: 'url' }, {})).toEqual({});
});
