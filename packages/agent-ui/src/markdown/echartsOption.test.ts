import { expect, it } from 'vitest';
import { readEChartsOption } from './echartsOption.js';

it('保留原生的数据集和组合图配置，用非 HTML 的提示层', () => {
  const option = {
    tooltip: { renderMode: 'html', trigger: 'axis', formatter: '{b}: {c}' },
    dataset: {
      source: [
        ['月份', '销量'],
        ['一月', 21],
      ],
    },
    series: [{ type: 'bar' }, { type: 'line' }],
  };
  expect(readEChartsOption(JSON.stringify(option))).toEqual({
    kind: 'ready',
    option: { ...option, tooltip: { ...option.tooltip, renderMode: 'richText' } },
  });
});

it.each(['[1, 2]', 'null', '{"series":', '{"data":[1e999]}'])('拒绝无效配置：%s', (source) => {
  expect(readEChartsOption(source)).toEqual({ kind: 'invalid' });
});

it.each([
  { title: { link: '/settings' } },
  { series: [{ symbol: 'image://remote-image' }] },
  { graphic: { style: { image: 'remote-image' } } },
  { toolbox: { feature: { dataView: {} } } },
  { dataset: { transform: { type: 'filter', config: { reg: 'pattern' } } } },
  { dataset: { source: ['a'.repeat(256 * 1024)] } },
])('不执行带副作用或超出预算的图表配置', (option) => {
  expect(readEChartsOption(JSON.stringify(option))).toEqual({ kind: 'unsupported' });
});
