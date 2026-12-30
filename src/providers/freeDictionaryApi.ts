import { sanitizeAudioUrl, sanitizeHttpsUrl, sanitizePlainText } from '../core/sanitizer';
import {
  DictionaryError,
  type DefinitionItem,
  type DictionaryEntry,
  type DictionaryProvider,
  type LookupOptions,
  type MeaningGroup,
  type PhoneticInfo,
} from '../types/dictionary';

export const FREE_DICTIONARY_API_BASE = 'https://api.dictionaryapi.dev/api/v2/entries/en';
export const DEFAULT_HTTP_TIMEOUT_MS = 6000;

interface RawPhonetic {
  text?: unknown;
  audio?: unknown;
  sourceUrl?: unknown;
  license?: { name?: unknown };
}

interface RawDefinition {
  definition?: unknown;
  example?: unknown;
  synonyms?: unknown;
}

interface RawMeaning {
  partOfSpeech?: unknown;
  definitions?: unknown;
  synonyms?: unknown;
}

interface RawApiEntry {
  word?: unknown;
  phonetic?: unknown;
  phonetics?: unknown;
  meanings?: unknown;
  sourceUrls?: unknown;
  license?: { name?: unknown; url?: unknown };
}

export type FetchLike = typeof fetch;

export class FreeDictionaryApiProvider implements DictionaryProvider {
  public readonly id = 'free-dictionary-api' as const;
  public readonly name = 'Free Dictionary API (Wiktionary)';
  public readonly isOffline = false;

  private readonly fetchImpl: FetchLike;
  private readonly baseUrl: string;
  private readonly defaultTimeoutMs: number;

  constructor(options?: { fetchImpl?: FetchLike; baseUrl?: string; timeoutMs?: number }) {
    this.fetchImpl = options?.fetchImpl ?? ((...args) => fetch(...args));
    this.baseUrl = options?.baseUrl ?? FREE_DICTIONARY_API_BASE;
    this.defaultTimeoutMs = options?.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;
  }

  public async lookup(word: string, options?: LookupOptions): Promise<DictionaryEntry> {
    const encodedWord = encodeURIComponent(word.toLowerCase());
    const url = `${this.baseUrl}/${encodedWord}`;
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
      throw new DictionaryError('NETWORK_ERROR', 'Unable to reach the online dictionary service.', {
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
        'Online dictionary rate limit reached. Please try again shortly or use offline mode.',
        {
          retryAfterSeconds: Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : undefined,
        },
      );
    }

    if (!response.ok) {
      throw new DictionaryError(
        'PROVIDER_ERROR',
        `Online dictionary service returned HTTP ${response.status}.`,
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (err) {
      throw new DictionaryError(
        'PROVIDER_ERROR',
        'Received malformed JSON from the online dictionary service.',
        { cause: err },
      );
    }

    return normalizeFreeDictionaryApiPayload(word, payload);
  }
}

export function normalizeFreeDictionaryApiPayload(
  query: string,
  payload: unknown,
): DictionaryEntry {
  if (!Array.isArray(payload) || payload.length === 0) {
    throw new DictionaryError('PROVIDER_ERROR', 'Unexpected dictionary response structure.');
  }

  const entries = payload.filter(
    (item): item is RawApiEntry => typeof item === 'object' && item !== null,
  );

  if (entries.length === 0) {
    throw new DictionaryError('NOT_FOUND', `No online definition found for "${query}".`);
  }

  const primary = entries[0]!;
  const canonicalWord = sanitizePlainText(primary.word, 120) || query;

  // Collect deduplicated phonetics
  const phonetics: PhoneticInfo[] = [];
  const seenPhoneticKeys = new Set<string>();

  for (const rawEntry of entries) {
    if (Array.isArray(rawEntry.phonetics)) {
      for (const item of rawEntry.phonetics as RawPhonetic[]) {
        if (!item || typeof item !== 'object') {
          continue;
        }
        const text = sanitizePlainText(item.text, 80) || undefined;
        const audioUrl = sanitizeAudioUrl(item.audio);
        if (!text && !audioUrl) {
          continue;
        }
        const key = `${text ?? ''}|${audioUrl ?? ''}`;
        if (seenPhoneticKeys.has(key)) {
          continue;
        }
        seenPhoneticKeys.add(key);
        phonetics.push({
          text,
          audioUrl,
          sourceUrl: sanitizeHttpsUrl(item.sourceUrl),
          licenseName: sanitizePlainText(item.license?.name, 80) || undefined,
        });
      }
    }
  }

  const topPhonetic =
    sanitizePlainText(primary.phonetic, 80) ||
    phonetics.find((p) => Boolean(p.text))?.text ||
    undefined;

  // Merge meanings grouped by partOfSpeech
  const posMap = new Map<string, DefinitionItem[]>();

  for (const rawEntry of entries) {
    if (!Array.isArray(rawEntry.meanings)) {
      continue;
    }
    for (const rawMeaning of rawEntry.meanings as RawMeaning[]) {
      if (!rawMeaning || typeof rawMeaning !== 'object') {
        continue;
      }
      const pos = sanitizePlainText(rawMeaning.partOfSpeech, 40).toLowerCase() || 'other';
      const meaningSynonyms = extractStringList(rawMeaning.synonyms, 6);
      const rawDefs = Array.isArray(rawMeaning.definitions)
        ? (rawMeaning.definitions as RawDefinition[])
        : [];

      const bucket = posMap.get(pos) ?? [];
      for (const rawDef of rawDefs) {
        if (!rawDef || typeof rawDef !== 'object') {
          continue;
        }
        const defText = sanitizePlainText(rawDef.definition, 500);
        if (!defText) {
          continue;
        }
        // Deduplicate identical definitions
        if (bucket.some((d) => d.definition.toLowerCase() === defText.toLowerCase())) {
          continue;
        }
        const example = sanitizePlainText(rawDef.example, 300) || undefined;
        const defSynonyms = extractStringList(rawDef.synonyms, 6);
        const mergedSynonyms = Array.from(
          new Set([...defSynonyms, ...(bucket.length === 0 ? meaningSynonyms : [])]),
        ).slice(0, 6);

        bucket.push({
          definition: defText,
          example,
          synonyms: mergedSynonyms,
        });
      }
      if (bucket.length > 0) {
        posMap.set(pos, bucket);
      }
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

  const sourceUrl = Array.isArray(primary.sourceUrls)
    ? sanitizeHttpsUrl(primary.sourceUrls[0])
    : undefined;
  const licenseName = sanitizePlainText(primary.license?.name, 80) || 'CC BY-SA 3.0 / Wiktionary';

  return {
    word: canonicalWord,
    query,
    phonetic: topPhonetic,
    phonetics,
    meanings,
    source: {
      id: 'free-dictionary-api',
      name: 'Free Dictionary API',
      url: sourceUrl ?? 'https://dictionaryapi.dev/',
      license: licenseName,
      attribution: `Source: Free Dictionary API / Wiktionary (${licenseName})`,
    },
    retrievedFrom: 'online',
    fetchedAt: Date.now(),
  };
}

function extractStringList(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const results: string[] = [];
  for (const item of value) {
    const cleaned = sanitizePlainText(item, 60);
    if (cleaned && !results.includes(cleaned)) {
      results.push(cleaned);
    }
    if (results.length >= limit) {
      break;
    }
  }
  return results;
}
