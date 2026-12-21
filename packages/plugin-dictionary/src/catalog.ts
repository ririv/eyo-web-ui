import type { DictionaryFailure, DictionaryInfo, DictionaryPort } from './contract';

export type DictionaryCatalog = { type: 'loading' }
  | { type: 'ready'; directory: string | null; dictionaries: readonly DictionaryInfo[] }
  | DictionaryFailure;

export async function readDictionaryCatalog(port: DictionaryPort): Promise<Exclude<DictionaryCatalog, { type: 'loading' }>> {
  try {
    const reply = await port.request({ type: 'list' });
    if (reply.type === 'catalog') return { type: 'ready', directory: reply.directory, dictionaries: reply.dictionaries };
    if (reply.type === 'failed' || reply.type === 'unavailable' || reply.type === 'invalidSelection') return reply;
  } catch {
    return { type: 'failed' };
  }
  return { type: 'failed' };
}
