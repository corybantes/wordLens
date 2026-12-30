import { sanitizeHttpsUrl, sanitizePlainText } from '../core/sanitizer';
import {
  DictionaryError,
  type DefinitionItem,
  type DictionaryEntry,
  type DictionaryProvider,
  type LookupOptions,
  type MeaningGroup,
  type PhoneticInfo,
} from '../types/dictionary';
import { DEFAULT_HTTP_TIMEOUT_MS, type FetchLike } from './freeDictionaryApi';

export const FREEDICTIONARYAPI_COM_BASE = 'https://freedictionaryapi.com/api/v1/entries/en';

interface RawComPronunciation {
  text?: unknown;
  type?: unknown;
}

interface RawComSense {
  definition?: unknown;
  examples?: unknown;
  synonyms?: unknown;
}

interface RawComEntry {
  partOfSpeech?: unknown;
  pronunciations?: unknown;
  senses?: unknown;
  synonyms?: unknown;
}

interface RawComResponse {
  word?: unknown;
  entries?: unknown;
  source?: {
    url?: unknown;
    license?: { name?: unknown };
  };
}

/**
 * Secondary free online dictionary provider backed by FreeDictionaryAPI.com (Wiktionary CC BY-SA 4.0).
 * Requires attribution to both FreeDictionaryAPI.com and the source Wiktionary page.
 */
export class FreeDictionaryComProvider implements DictionaryProvider {
  public readonly id = 'freedictionaryapi-com' as const;
  public readonly name = 'FreeDictionaryAPI.com (Wiktionary)';
  public readonly isOffline = false;

  private readonly fetchImpl: FetchLike;
  private readonly baseUrl: string;
  private readonly defaultTimeoutMs: number;

  constructor(options?: { fetchImpl?: FetchLike; baseUrl?: string; timeoutMs?: number }) {
    this.fetchImpl = options?.fetchImpl ?? ((...args) => fetch(...args));
    this.baseUrl = options?.baseUrl ?? FREEDICTIONARYAPI_COM_BASE;
    this.defaultTimeoutMs = options?.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;
  }

  public async lookup(word: string, options?: LookupOptions): Promise<DictionaryEntry> {
    const encoded = encodeURIComponent(word.toLowerCase());
    const url = `${this.baseUrl}/${encoded}`;
    const timeoutMs = options?.timeoutMs ?? this.defaultTimeoutMs;

    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    options?.signal?.addEventListener('abort', onExternalAbort, { once: true });

    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new DictionaryError('TIMEOUT', 'The online dictionary request timed out.', {
          cause: err,
        });
      }
      throw new DictionaryError('NETWORK_ERROR', 'Unable to reach FreeDictionaryAPI.com.', {
        cause: err,
      });
    } finally {
      clearTimeout(timer);
      options?.signal?.removeEventListener('abort', onExternalAbort);
    }

    if (response.status === 404) {
      throw new DictionaryError('NOT_FOUND', `No online definition found for "${word}".`);
    }

    if (response.status === 429) {
      const retryHeader = response.headers.get('Retry-After');
      const retryAfterSeconds = retryHeader ? Number.parseInt(retryHeader, 10) : undefined;
      throw new DictionaryError(
        'RATE_LIMITED',
        'FreeDictionaryAPI.com rate limit reached (1,000 req/hr per IP).',
        {
          retryAfterSeconds: Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : undefined,
        },
      );
    }

    if (!response.ok) {
      throw new DictionaryError(
        'PROVIDER_ERROR',
        `FreeDictionaryAPI.com returned HTTP ${response.status}.`,
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (err) {
      throw new DictionaryError(
        'PROVIDER_ERROR',
        'Received malformed JSON from FreeDictionaryAPI.com.',
        { cause: err },
      );
    }

    return normalizeFreeDictionaryComPayload(word, payload);
  }
}

export function normalizeFreeDictionaryComPayload(
  query: string,
  payload: unknown,
): DictionaryEntry {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new DictionaryError('PROVIDER_ERROR', 'Unexpected FreeDictionaryAPI.com response.');
  }

  const data = payload as RawComResponse;
  const rawEntries = Array.isArray(data.entries) ? (data.entries as RawComEntry[]) : [];

  if (rawEntries.length === 0) {
    throw new DictionaryError('NOT_FOUND', `No online definition found for "${query}".`);
  }

  const canonicalWord = sanitizePlainText(data.word, 120) || query;
  const phonetics: PhoneticInfo[] = [];
  const seenPhonetics = new Set<string>();
  const posMap = new Map<string, DefinitionItem[]>();

  for (const entry of rawEntries) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    if (Array.isArray(entry.pronunciations)) {
      for (const p of entry.pronunciations as RawComPronunciation[]) {
        const text = sanitizePlainText(p?.text, 80);
        if (text && !seenPhonetics.has(text)) {
          seenPhonetics.add(text);
          phonetics.push({ text });
        }
      }
    }

    const pos = sanitizePlainText(entry.partOfSpeech, 40).toLowerCase() || 'other';
    const entrySyns = Array.isArray(entry.synonyms)
      ? entry.synonyms.map((s) => sanitizePlainText(s, 60)).filter(Boolean)
      : [];
    const senses = Array.isArray(entry.senses) ? (entry.senses as RawComSense[]) : [];
    const bucket = posMap.get(pos) ?? [];

    for (const sense of senses) {
      const def = sanitizePlainText(sense?.definition, 500);
      if (!def) {
        continue;
      }
      const firstExample = Array.isArray(sense.examples)
        ? sanitizePlainText(sense.examples[0], 300) || undefined
        : undefined;
      const senseSyns = Array.isArray(sense.synonyms)
        ? sense.synonyms.map((s) => sanitizePlainText(s, 60)).filter(Boolean)
        : [];
      const mergedSynonyms = Array.from(
        new Set([...senseSyns, ...(bucket.length === 0 ? entrySyns : [])]),
      ).slice(0, 6);

      bucket.push({
        definition: def,
        example: firstExample,
        synonyms: mergedSynonyms,
      });
    }

    if (bucket.length > 0) {
      posMap.set(pos, bucket);
    }
  }

  const meanings: MeaningGroup[] = Array.from(posMap.entries()).map(
    ([partOfSpeech, definitions]) => ({
      partOfSpeech,
      definitions,
    }),
  );

  if (meanings.length === 0) {
    throw new DictionaryError('NOT_FOUND', `No definitions available for "${query}".`);
  }

  const sourceUrl = sanitizeHttpsUrl(data.source?.url) ?? 'https://freedictionaryapi.com/';
  const licenseName = sanitizePlainText(data.source?.license?.name, 80) || 'CC BY-SA 4.0';

  return {
    word: canonicalWord,
    query,
    phonetic: phonetics[0]?.text,
    phonetics,
    meanings,
    source: {
      id: 'freedictionaryapi-com',
      name: 'FreeDictionaryAPI.com',
      url: sourceUrl,
      license: licenseName,
      attribution: `Source: FreeDictionaryAPI.com / Wiktionary (${licenseName})`,
    },
    retrievedFrom: 'online',
    fetchedAt: Date.now(),
  };
}
