import type { DictionaryLibraryReply, DictionaryReply } from '@ririv/plugin-dictionary/contract';
import type { DictionaryText } from '@ririv/plugin-dictionary/contract';
import methods from '$lib/bridge/mobilePlatformMethods.generated';
import { MOCK_DICTIONARY_FOLDER } from '../files/files';
import { mockRpcRoutes, mockStringParam } from '../rpc';
import { MockDictionaryId } from '../fixtures/dictionaryIds';

const aiTerms = new Map([
  ['Transformer', '<p>一种以注意力机制建模序列的神经网络架构。</p><p>相关词条：<a href="entry://%E8%87%AA%E6%B3%A8%E6%84%8F%E5%8A%9B">自注意力</a></p>'],
  ['自注意力', '<p>序列中的每个位置按与其它位置的相关程度分配权重。</p><p>相关词条：<a href="entry://Token">Token</a></p>'],
  ['Token', '<p>模型读写文本时使用的基本单位。</p>'],
]);
const technicalTerms = new Map([
  ['Fibonacci', '<p>每项是前两项之和的数列。</p>'],
  ['Token', '<p>词法单元：文本被分析后得到的一个有意义的单位。</p>'],
]);
const dictionaries = [
  { info: { id: MockDictionaryId.Reference, title: 'AI Terms Demo', volumes: 0 }, articles: aiTerms },
  { info: { id: MockDictionaryId.Technical, title: 'Technical Glossary Demo', volumes: 0 }, articles: technicalTerms },
];

function matchDemo({ text, complete }: DictionaryText, articles: ReadonlyMap<string, string>) {
  const last = /[\p{L}\p{N}]+$/u.exec(text);
  const settled = !complete && last ? last.index : text.length;
  const ranges = [...articles.keys()].flatMap((key) => {
    const matches: Array<{ start: number; end: number }> = [];
    for (let start = text.indexOf(key); start !== -1; start = text.indexOf(key, start + key.length)) {
      const end = start + key.length;
      if (end > settled) continue;
      if (/^[A-Za-z]/u.test(key) &&
          (/[A-Za-z0-9]/u.test(text[start - 1] ?? '') || /[A-Za-z0-9]/u.test(text[end] ?? ''))) continue;
      matches.push({ start, end });
    }
    return matches;
  });
  return { settled, ranges: ranges.sort((a, b) => a.start - b.start) };
}

export function mockDictionaryRoutes(pickDirectory: () => Promise<string | null>) {
  let directory = MOCK_DICTIONARY_FOLDER;
  return mockRpcRoutes([
    [methods.dictionaryRequest, (params): DictionaryReply => {
      const active = directory === MOCK_DICTIONARY_FOLDER || MOCK_DICTIONARY_FOLDER.startsWith(`${directory.replace(/\/$/u, '')}/`)
        ? dictionaries : [];
      switch (params?.type) {
        case 'list':
          return { type: 'catalog', directory, dictionaries: active.map(({ info }) => info) };
        case 'lookup': {
          const dictionary = active.find(({ info }) => info.id === mockStringParam(params, 'id'));
          if (!dictionary) return { type: 'unavailable' };
          const headword = mockStringParam(params, 'term');
          const markup = dictionary.articles.get(headword);
          return markup ? { type: 'found', headword, markup } : { type: 'notFound' };
        }
        case 'search': {
          if (!Array.isArray(params.ids) || !params.ids.every((id) => typeof id === 'string')) {
            throw new TypeError('无效的词典搜索参数');
          }
          const query = mockStringParam(params, 'query').trim().toLowerCase();
          if (Array.from(query).length > 128) return { type: 'failed' };
          if (!query) return { type: 'searchResults', hits: [] };
          const scope = [...new Set<string>(params.ids)].map((id) => active.find(({ info }) => info.id === id));
          if (scope.some((dictionary) => !dictionary)) return { type: 'unavailable' };
          const hits = scope.flatMap((dictionary) => {
            if (!dictionary) return [];
            return [...dictionary.articles.keys()]
              .filter((headword) => headword.toLowerCase().startsWith(query))
              .map((headword) => ({ dictionaryId: dictionary.info.id, dictionaryTitle: dictionary.info.title, headword }));
          });
          hits.sort((a, b) => Number(b.headword.toLowerCase() === query) - Number(a.headword.toLowerCase() === query));
          return { type: 'searchResults', hits: hits.slice(0, 40) };
        }
        case 'match': {
          const dictionary = active.find(({ info }) => info.id === mockStringParam(params, 'id'));
          if (!dictionary) return { type: 'unavailable' };
          if (!Array.isArray(params.texts) || !params.texts.every((input) =>
            input && typeof input.text === 'string' && typeof input.complete === 'boolean')) {
            throw new TypeError('无效的词典匹配参数');
          }
          return { type: 'matches', results: params.texts.map((text) => matchDemo(text, dictionary.articles)) };
        }
        default: throw new TypeError('无效的词典请求');
      }
    }],
    [methods.dictionaryChooseLibrary, async (): Promise<DictionaryLibraryReply> => {
      const path = await pickDirectory();
      if (path === null) return { type: 'cancelled' };
      directory = path;
      return { type: 'selected' };
    }],
  ]);
}
