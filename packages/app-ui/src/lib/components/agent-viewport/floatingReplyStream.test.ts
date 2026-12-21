import { expect, it } from 'vitest';
import { createFloatingReplyStream, type FloatingReply } from './floatingReplyStream';

const plain = (text: string) => [{ text, styles: [] }];
const textOf = (runs: readonly { text: string }[]) => runs.map(({ text }) => text).join('');
const live = { type: 'live' } as const;
const baseline = { type: 'baseline' } as const;
const finished = (items: FloatingReply[]) => items.flatMap((item) =>
  item.phase === 'complete' ? [{ id: item.id, phase: item.phase, runs: item.runs }] : [],
);
const textAt = (reply: FloatingReply) => 'runs' in reply ? textOf(reply.runs) : '';

function liveProjection() {
  const project = createFloatingReplyStream();
  return (turn: string, messages: Parameters<typeof project>[1]) => project(turn, messages, live);
}

it('未完句原位增长，封段沿用同一 ID，不重播历史', () => {
  const project = createFloatingReplyStream();
  expect(project('old', [{ id: 'a', text: '历史回复。', complete: true }], baseline)).toEqual([]);
  expect(project('new', [{ id: 'b', text: '第一句。下一', complete: false }], live)).toEqual([
    { id: JSON.stringify(['new', 'b', 0]), phase: 'streaming', runs: plain('第一句。下一') },
  ]);
  expect(project('new', [{ id: 'b', text: '第一句。下一句', complete: false }], live)).toEqual([
    { id: JSON.stringify(['new', 'b', 0]), phase: 'streaming', runs: plain('第一句。下一句') },
  ]);
  expect(project('new', [{ id: 'b', text: '第一句。下一句', complete: false }], live)).toEqual([]);
  expect(project('new', [{ id: 'b', text: '第一句。下一句', complete: true }], live)).toEqual([
    { id: JSON.stringify(['new', 'b', 0]), phase: 'complete', runs: plain('第一句。下一句') },
  ]);
});

it('新到的完整回复可展示，空文本不产生气泡，长文本有界切段', () => {
  const project = liveProjection();
  project('old', []);
  expect(finished(project('new', [{ id: 'a', text: '完成！', complete: true }]))[0].runs).toEqual(
    plain('完成！'),
  );
  expect(project('new', [{ id: 'b', text: ' \n ', complete: true }])).toEqual([]);
  const chunks = project('new', [{ id: 'c', text: '好'.repeat(1000), complete: true }]).map(textAt);
  expect(chunks.every((text) => text.length <= 512)).toBe(true);
  expect(chunks.join('')).toHaveLength(1000);
});

it('等内联格式闭合再切字幕，同一粗体跨两句仍然连续', () => {
  const project = liveProjection();
  function stream(text: string, complete = false) {
    return finished(project('turn', [{ id: 'a', text, complete }])).map(({ runs }) => runs);
  }
  expect(stream('普通。**第一句。')).toEqual([]);
  expect(stream('普通。**第一句。第二句。**')).toEqual([]);
  expect(stream('普通。**第一句。第二句。**', true)).toEqual([
    [{ text: '普通。', styles: [] }, { text: '第一句。第二句。', styles: ['bold'] }],
  ]);
});

it('保留混合样式和链接文字，但不发送网址、HTML、表格和代码块', () => {
  const project = liveProjection();
  project('turn', []);
  const result = project('turn', [
    {
      id: 'a',
      complete: true,
      text:
        '先读 **重点和*斜体***，再看 [说明](https://example.com/secret) 和 `x != y?`。\n\n' +
        '| 表头 | 内容 |\n| --- | --- |\n| 不显示 | 表格 |\n\n' +
        '```sh\nnever-print-me\n```\n\n<div>不显示 HTML</div>\n\n结尾。',
    },
  ]);
  expect(finished(result).map(({ runs }) => runs)).toEqual([
    [
      { text: '先读 ', styles: [] },
      { text: '重点和', styles: ['bold'] },
      { text: '斜体', styles: ['bold', 'italic'] },
      { text: '，再看 说明 和 ', styles: [] },
      { text: 'x != y?', styles: ['code'] },
      { text: '。', styles: [] },
    ],
    plain('结尾。'),
  ]);
});

it('实时字幕不会把待确认的链接或表格头发出去', () => {
  const project = liveProjection();
  const turn = (text: string, complete = false) =>
    project('turn', [{ id: 'a', text, complete }]).map(textAt);
  expect(turn('提示。 [下一步。')).toEqual(['提示。']);
  expect(turn('提示。 [下一步。](https://example.com)\n\n| 表头！ | 字段 |')).toEqual(['提示。 下一步。']);
  expect(
    turn(
      '提示。 [下一步。](https://example.com)\n\n| 表头！ | 字段 |\n| --- | --- |\n\n结束。',
      true,
    ),
  ).toEqual(['结束。']);
});

it('逐字流式投影与整条回复一致，不把图片前导符当成字幕', () => {
  const markdown = '开始。**重点。第二句。**\n\n![测试](https://example.com/test.png)\n\n*结尾*。';
  const streamed = liveProjection();
  const completed = liveProjection();
  completed('turn', []);
  const close = (project: ReturnType<typeof liveProjection>) =>
    project('turn', [{ id: 'a', text: markdown, complete: true }]);
  const captions = Array.from(markdown).flatMap((_, index, characters) =>
    streamed('turn', [{ id: 'a', text: characters.slice(0, index + 1).join(''), complete: false }]),
  );
  expect(finished([...captions, ...close(streamed)])).toEqual(close(completed));
});

it('切换补播只取最终回复；原地收到的过程说明仍实时播放', () => {
  const project = createFloatingReplyStream();
  const messages = [
    { id: 'progress', text: '旧的过程说明。', complete: true },
    { id: 'final', text: '**未读结果。**', complete: true },
  ];
  const output = project('b', messages, { type: 'catchUp', finalId: 'final' });
  expect(finished(output).map(({ runs }) => runs)).toEqual([[{ text: '未读结果。', styles: ['bold'] }]]);
  expect(project('a', messages, baseline)).toEqual([]);
  expect(project('b', messages, baseline)).toEqual([]);
  const newest = project(
    'b-new',
    [{ id: 'progress', text: '新的过程说明。', complete: false }],
    live,
  );
  expect(newest.map(textAt)).toEqual(['新的过程说明。']);
});

it('切入运行中的会话时不会从头播已经生成的当前段落', () => {
  const project = createFloatingReplyStream();
  expect(
    project('running', [{ id: 'a', text: '**之前。之前的半', complete: false }], baseline),
  ).toEqual([]);
  expect(
    project(
      'running',
      [{ id: 'a', text: '**之前。之前的半句。**\n\n**全新的句子。**', complete: false }],
      live,
    ).flatMap((item) => 'runs' in item ? [item.runs] : []),
  ).toEqual([[{ text: '全新的句子。', styles: ['bold'] }]]);
});

it('有 Markdown 样式的短回复也在完成前更新，切轮次清掉未封段的草稿', () => {
  const project = liveProjection();
  const id = JSON.stringify(['a', 'r', 0]);
  expect(project('a', [{ id: 'r', text: '先看 **重', complete: false }])).toEqual([
    { id, phase: 'streaming', runs: plain('先看') },
  ]);
  expect(project('a', [{ id: 'r', text: '先看 **重点**', complete: false }])).toEqual([
    { id, phase: 'streaming', runs: [{ text: '先看 ', styles: [] }, { text: '重点', styles: ['bold'] }] },
  ]);
  expect(project('b', [])).toEqual([{ id, phase: 'removed' }]);
});
