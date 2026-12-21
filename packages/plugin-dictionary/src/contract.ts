export type DictionaryInfo = Readonly<{ id: string; title: string; volumes: number }>;
export type DictionaryPreference = Readonly<{ id: string; enabled: boolean }>;
export type DictionaryListRow = DictionaryPreference & Readonly<{ name: string }>;
export type DictionaryText = Readonly<{ text: string; complete: boolean }>;
export type DictionaryMatch = Readonly<{
  settled: number;
  ranges: readonly { start: number; end: number }[];
}>;
export type DictionarySearchHit = Readonly<{ dictionaryId: string; dictionaryTitle: string; headword: string }>;
export type DictionaryCommand =
  | { type: 'list' }
  | { type: 'match'; id: string; texts: readonly DictionaryText[] }
  | { type: 'lookup'; id: string; term: string }
  | { type: 'search'; ids: readonly string[]; query: string };
export type DictionaryFailure =
  | { type: 'invalidSelection' }
  | { type: 'unavailable' }
  | { type: 'failed' };
export type DictionaryReply =
  | { type: 'catalog'; directory: string | null; dictionaries: readonly DictionaryInfo[] }
  | { type: 'matches'; results: readonly DictionaryMatch[] }
  | { type: 'searchResults'; hits: readonly DictionarySearchHit[] }
  | { type: 'found'; headword: string; markup: string }
  | { type: 'notFound' }
  | DictionaryFailure;
export type DictionaryLibraryReply =
  | { type: 'selected' }
  | { type: 'cancelled' }
  | DictionaryFailure;

export interface DictionaryPort {
  request(command: DictionaryCommand): Promise<DictionaryReply>;
  chooseLibrary(): Promise<DictionaryLibraryReply>;
}
