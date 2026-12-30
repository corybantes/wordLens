import { describe, expect, it, vi } from 'vitest';
import { FreeDictionaryApiProvider } from '../../src/providers/freeDictionaryApi';
import { FreeDictionaryComProvider } from '../../src/providers/freeDictionaryCom';
import { DictionaryError } from '../../src/types/dictionary';

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...(headers ?? {}) },
  });
}

describe('Online dictionary providers', () => {
  it('FreeDictionaryApiProvider normalizes entries, phonetics, audio, examples, synonyms, and license', async () => {
    const mockFetch = vi.fn(async () =>
      jsonResponse([
        {
          word: 'ephemeral',
          phonetic: '/ɪˈfɛm.ə.ɹəl/',
          phonetics: [
            {
              text: '/ɪˈfɛm.ə.ɹəl/',
              audio: '//api.dictionaryapi.dev/media/pronunciations/en/ephemeral-us.mp3',
            },
            {
              text: '/ɪˈfɛm.ə.ɹəl/',
              audio: 'javascript:alert(1)',
            },
          ],
          meanings: [
            {
              partOfSpeech: 'adjective',
              synonyms: ['fleeting', 'transient'],
              definitions: [
                {
                  definition: 'Lasting for a short period of time.',
                  example: 'Fame in the world of rock and pop is largely ephemeral.',
                  synonyms: ['brief'],
                },
              ],
            },
          ],
          sourceUrls: ['https://en.wiktionary.org/wiki/ephemeral'],
          license: { name: 'CC BY-SA 3.0' },
        },
      ]),
    );

    const provider = new FreeDictionaryApiProvider({ fetchImpl: mockFetch });
    const entry = await provider.lookup('ephemeral');

    expect(entry.word).toBe('ephemeral');
    expect(entry.phonetic).toBe('/ɪˈfɛm.ə.ɹəl/');
    expect(entry.phonetics[0]?.audioUrl).toBe(
      'https://api.dictionaryapi.dev/media/pronunciations/en/ephemeral-us.mp3',
    );
    // Malicious audio URL must be stripped
    expect(entry.phonetics.every((p) => !p.audioUrl?.startsWith('javascript:'))).toBe(true);
    expect(entry.meanings[0]?.partOfSpeech).toBe('adjective');
    expect(entry.meanings[0]?.definitions[0]?.synonyms).toEqual(['brief', 'fleeting', 'transient']);
    expect(entry.source.license).toBe('CC BY-SA 3.0');
  });

  it('FreeDictionaryApiProvider classifies 404, 429, 500, malformed JSON, and timeouts', async () => {
    const provider404 = new FreeDictionaryApiProvider({
      fetchImpl: async () => jsonResponse({ title: 'No Definitions Found' }, 404),
    });
    await expect(provider404.lookup('zzzzword')).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const provider429 = new FreeDictionaryApiProvider({
      fetchImpl: async () => jsonResponse({}, 429, { 'Retry-After': '30' }),
    });
    try {
      await provider429.lookup('test');
      expect.unreachable('Should throw RATE_LIMITED');
    } catch (err) {
      expect(err).toBeInstanceOf(DictionaryError);
      expect((err as DictionaryError).code).toBe('RATE_LIMITED');
      expect((err as DictionaryError).retryAfterSeconds).toBe(30);
    }

    const provider500 = new FreeDictionaryApiProvider({
      fetchImpl: async () => jsonResponse({}, 503),
    });
    await expect(provider500.lookup('test')).rejects.toMatchObject({ code: 'PROVIDER_ERROR' });

    const providerBadJson = new FreeDictionaryApiProvider({
      fetchImpl: async () => new Response('not-json', { status: 200 }),
    });
    await expect(providerBadJson.lookup('test')).rejects.toMatchObject({ code: 'PROVIDER_ERROR' });

    const providerTimeout = new FreeDictionaryApiProvider({
      timeoutMs: 25,
      fetchImpl: (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const abortErr = new Error('Aborted');
            abortErr.name = 'AbortError';
            reject(abortErr);
          });
        }),
    });
    await expect(providerTimeout.lookup('slow')).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('FreeDictionaryComProvider normalizes Wiktionary CC BY-SA 4.0 responses with attribution', async () => {
    const mockFetch = vi.fn(async () =>
      jsonResponse({
        word: 'lucid',
        entries: [
          {
            partOfSpeech: 'adjective',
            pronunciations: [{ text: '/ˈluː.sɪd/' }],
            senses: [
              {
                definition: 'Expressed clearly; easy to understand.',
                examples: ['She gave a lucid explanation of the algorithm.'],
                synonyms: ['clear', 'coherent'],
              },
            ],
          },
        ],
        source: {
          url: 'https://en.wiktionary.org/wiki/lucid',
          license: { name: 'CC BY-SA 4.0' },
        },
      }),
    );

    const provider = new FreeDictionaryComProvider({ fetchImpl: mockFetch });
    const entry = await provider.lookup('lucid');

    expect(entry.word).toBe('lucid');
    expect(entry.phonetic).toBe('/ˈluː.sɪd/');
    expect(entry.meanings[0]?.definitions[0]?.definition).toContain('Expressed clearly');
    expect(entry.source.attribution).toContain('FreeDictionaryAPI.com');
    expect(entry.source.url).toBe('https://en.wiktionary.org/wiki/lucid');
  });
});
