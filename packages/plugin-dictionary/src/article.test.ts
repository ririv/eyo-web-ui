import { expect, it } from 'vitest';
import { articleParts } from './article';

it('只输出纯文本和词条导航，不挂载脚本、图片或外链', () => {
  expect(articleParts(
    '<p>词义</p><script>window.alert(1)</script><style>body{display:none}</style>'
    + '<iframe src="https://example.test/"></iframe>'
    + '<a href="entry://%E8%AF%8D%E5%85%83">Token</a>'
    + '<a href="https://example.test/">外链</a><img src="https://example.test/logo.png">',
  )).toEqual([
    { type: 'text', text: '词义\n' },
    { type: 'entry', term: '词元', label: 'Token' },
    { type: 'text', text: '外链' },
  ]);
});
