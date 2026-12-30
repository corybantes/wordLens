export type DictionaryProviderId =
  'free-dictionary-api' | 'freedictionaryapi-com' | 'offline-wordnet';

export type RetrievalOrigin = 'online' | 'offline' | 'cache';

export interface PhoneticInfo {
  text?: string;
  audioUrl?: string;
  sourceUrl?: string;
  licenseName?: string;
}

export interface DefinitionItem {
  definition: string;
  example?: string;
  synonyms: string[];
}

export interface MeaningGroup {
  partOfSpeech: string;
  definitions: DefinitionItem[];
}

export interface DictionarySourceInfo {
  id: DictionaryProviderId;
  name: string;
  url?: string;
  license: string;
  attribution: string;
}

export interface DictionaryEntry {
  word: string;
  query: string;
  phonetic?: string;
  phonetics: PhoneticInfo[];
  meanings: MeaningGroup[];
  source: DictionarySourceInfo;
  retrievedFrom: RetrievalOrigin;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  fetchedAt: number;
}

export type LookupErrorCode =
  | 'EMPTY_INPUT'
  | 'TOO_LONG'
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'OFFLINE_NO_NETWORK'
  | 'OFFLINE_DICT_UNAVAILABLE'
  | 'OFFLINE_DICT_CORRUPTED'
  | 'STORAGE_QUOTA_EXCEEDED'
  | 'RATE_LIMITED'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'PROVIDER_ERROR'
  | 'EXTENSION_DISABLED';

export class DictionaryError extends Error {
  public readonly code: LookupErrorCode;
  public readonly retryAfterSeconds?: number;
  public readonly causeError?: unknown;

  constructor(
    code: LookupErrorCode,
    message: string,
    options?: { retryAfterSeconds?: number; cause?: unknown },
  ) {
    super(message);
    this.name = 'DictionaryError';
    this.code = code;
    this.retryAfterSeconds = options?.retryAfterSeconds;
    this.causeError = options?.cause;
  }
}

export interface LookupOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface DictionaryProvider {
  readonly id: DictionaryProviderId;
  readonly name: string;
  readonly isOffline: boolean;
  lookup(word: string, options?: LookupOptions): Promise<DictionaryEntry>;
}

export interface LookupSuccessResult {
  ok: true;
  entry: DictionaryEntry;
}

export interface LookupErrorResult {
  ok: false;
  query: string;
  code: LookupErrorCode;
  message: string;
  retryAfterSeconds?: number;
  offlineHint?: string;
}

export type LookupResult = LookupSuccessResult | LookupErrorResult;

export interface OfflineDictionaryMetadata {
  version: string;
  datasetName: string;
  license: string;
  attribution: string;
  wordCount: number;
  synsetCount: number;
  sha256: string;
  installedAt: number;
  compressedBytes: number;
}

export type OfflineDictionaryStatusState =
  'not-installed' | 'installing' | 'ready' | 'corrupted' | 'quota-exceeded' | 'error';

export interface OfflineDictionaryStatus {
  state: OfflineDictionaryStatusState;
  metadata?: OfflineDictionaryMetadata;
  errorMessage?: string;
}
