import type { DictionaryMatch, DictionaryPort, DictionaryText } from '@ririv/plugin-dictionary/contract';

/** 把各词典的确认边界和匹配合成一份可继续追加的正文前缀。 */
export function mergeDictionaryMatches(matches: readonly DictionaryMatch[]): DictionaryMatch {
  let settled = Infinity;
  const ranges = matches.flatMap((match) => {
    settled = Math.min(settled, match.settled);
    return match.ranges;
  }).sort((a, b) => a.start - b.start);
  // 重叠词条归为连续的簇；未确定的边界不能截断一个簇。
  const merged: DictionaryMatch['ranges'][number][] = [];
  for (let i = 0; i < ranges.length && ranges[i].start < settled;) {
    const start = ranges[i].start;
    let end = ranges[i].end;
    let next = i + 1;
    while (next < ranges.length && ranges[next].start < end) end = Math.max(end, ranges[next++].end);
    if (end > settled) {
      settled = start;
      break;
    }
    const selected: typeof merged = [];
    for (const range of ranges.slice(i, next).sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start)) {
      if (!selected.some((other) => other.start < range.end && range.start < other.end)) selected.push(range);
    }
    merged.push(...selected.sort((a, b) => a.start - b.start));
    i = next;
  }
  if (!Number.isFinite(settled)) throw new Error('缺少词典匹配结果');
  return { settled, ranges: merged };
}

/** 同一时刻只让一个可视消息读磁盘；过期请求不发给原生。 */
export function createDictionaryMatchQueue(port: DictionaryPort) {
  let tail = Promise.resolve();
  async function matchOne(id: string, texts: readonly DictionaryText[], signal: AbortSignal) {
    signal.throwIfAborted();
    const reply = await port.request({ type: 'match', id, texts });
    signal.throwIfAborted();
    if (reply.type !== 'matches' || reply.results.length !== texts.length) {
      throw new Error('词典没有返回完整的匹配结果');
    }
    for (const [index, result] of reply.results.entries()) {
      const { text, complete } = texts[index];
      if (!Number.isInteger(result.settled) || result.settled < 0 ||
        result.settled > text.length || (complete && result.settled !== text.length)) {
        throw new Error('词典返回的确认边界无效');
      }
      let end = 0;
      for (const range of result.ranges) {
        if (!Number.isInteger(range.start) || !Number.isInteger(range.end) ||
          range.start < end || range.end <= range.start || range.end > result.settled) {
          throw new Error('词典返回的词条范围无效');
        }
        end = range.end;
      }
    }
    return reply.results;
  }
  return (ids: readonly string[], texts: readonly DictionaryText[], signal: AbortSignal) => {
    const request = tail.then(async () => {
      const results: (readonly DictionaryMatch[])[] = [];
      for (const id of ids) results.push(await matchOne(id, texts, signal));
      return texts.map((_, index) => mergeDictionaryMatches(results.map((result) => result[index])));
    });
    tail = request.then(() => undefined, () => undefined);
    return request;
  };
}
