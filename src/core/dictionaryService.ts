import { LookupCache } from './cache';
import { normalizeLookupText } from './textNormalizer';
import {
  DictionaryError,
  type DictionaryEntry,
  type DictionaryProvider,
  type LookupErrorResult,
  type LookupResult,
} from '../types/dictionary';
import type { OnlineProviderId, UserSettings } from '../types/settings';

export interface DictionaryServiceDependencies {
  onlineProviders: Record<OnlineProviderId, DictionaryProvider>;
  offlineProvider: DictionaryProvider;
  cache: LookupCache;
  getSettings: () => Promise<UserSettings>;
  isOnline?: () => boolean;
}

const FALLBACK_ELIGIBLE_ONLINE_ERRORS = new Set([
  'NETWORK_ERROR',
  'TIMEOUT',
  'RATE_LIMITED',
  'PROVIDER_ERROR',
  'NOT_FOUND',
]);

/**
 * High-level orchestrator for all dictionary lookups.
 * Enforces input validation, user settings (source selection), local caching,
 * in-flight deduplication, strict offline mode (zero network requests),
 * and automatic online-to-offline fallback.
 */
export class DictionaryService {
  private readonly onlineProviders: Record<OnlineProviderId, DictionaryProvider>;
  private readonly offlineProvider: DictionaryProvider;
  private readonly cache: LookupCache;
  private readonly getSettings: () => Promise<UserSettings>;
  private readonly isOnline: () => boolean;

  constructor(deps: DictionaryServiceDependencies) {
    this.onlineProviders = deps.onlineProviders;
    this.offlineProvider = deps.offlineProvider;
    this.cache = deps.cache;
    this.getSettings = deps.getSettings;
    this.isOnline =
      deps.isOnline ?? (() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  }

  public async lookup(rawText: string): Promise<LookupResult> {
    const settings = await this.getSettings();
    if (!settings.enabled) {
      return {
        ok: false,
        query: rawText.trim(),
        code: 'EXTENSION_DISABLED',
        message: 'WordLens is currently disabled. Enable it from the extension popup or settings.',
      };
    }

    let normalized;
    try {
      normalized = normalizeLookupText(rawText);
    } catch (err) {
      return toErrorResult(rawText.trim(), err);
    }

    const query = normalized.normalized;
    const lookupKey = normalized.lookupKey;
    const sourceMode = settings.dictionarySource;
    const onlineProvider =
      this.onlineProviders[settings.onlineProvider] ?? this.onlineProviders['free-dictionary-api'];

    // 1. Offline-only mode: NEVER touch the network or online cache
    if (sourceMode === 'offline-only') {
      return this.lookupOfflineOnly(query, lookupKey);
    }

    // 2. Check online lookup cache first (works even if currently offline!)
    const cached = await this.cache.get(onlineProvider.id, lookupKey);
    if (cached) {
      return {
        ok: true,
        entry: {
          ...cached,
          query,
        },
      };
    }

    // 3. In 'auto' or 'online-with-fallback' mode, skip unnecessary network call if browser reports offline
    const browserOnline = this.isOnline();
    if (!browserOnline && (sourceMode === 'auto' || sourceMode === 'online-with-fallback')) {
      return this.lookupOfflineFallback(
        query,
        lookupKey,
        'No internet connection — served from local offline dictionary.',
      );
    }

    // 4. Attempt online lookup with in-flight request deduplication
    const dedupeKey = this.cache.makeKey(onlineProvider.id, lookupKey);
    const cacheGen = this.cache.getGeneration();
    try {
      const entry = await this.cache.deduplicate(dedupeKey, async () => {
        const fetched = await onlineProvider.lookup(query);
        await this.cache.set(onlineProvider.id, lookupKey, fetched, cacheGen);
        return fetched;
      });
      return { ok: true, entry };
    } catch (onlineErr) {
      const errCode = onlineErr instanceof DictionaryError ? onlineErr.code : 'NETWORK_ERROR';

      // All online-capable modes gracefully fall back to offline dictionary when available
      if (FALLBACK_ELIGIBLE_ONLINE_ERRORS.has(errCode)) {
        const reason = describeFallbackReason(errCode);
        const offlineResult = await this.tryOfflineFallback(query, lookupKey, reason);
        if (offlineResult) {
          return offlineResult;
        }
      }

      return toErrorResult(query, onlineErr, !browserOnline);
    }
  }

  private async lookupOfflineOnly(query: string, lookupKey: string): Promise<LookupResult> {
    try {
      const entry = await this.offlineProvider.lookup(lookupKey);
      return {
        ok: true,
        entry: {
          ...entry,
          query,
          retrievedFrom: 'offline',
        },
      };
    } catch (err) {
      return toErrorResult(query, err, true);
    }
  }

  private async lookupOfflineFallback(
    query: string,
    lookupKey: string,
    reason: string,
  ): Promise<LookupResult> {
    try {
      const entry = await this.offlineProvider.lookup(lookupKey);
      return {
        ok: true,
        entry: {
          ...entry,
          query,
          retrievedFrom: 'offline',
          fallbackUsed: true,
          fallbackReason: reason,
        },
      };
    } catch (err) {
      if (err instanceof DictionaryError && err.code === 'NOT_FOUND') {
        return {
          ok: false,
          query,
          code: 'NOT_FOUND',
          message: `No offline definition found for "${query}".`,
          offlineHint:
            'You appear to be offline; connect to the internet to check online Wiktionary definitions.',
        };
      }
      return toErrorResult(query, err, true);
    }
  }

  private async tryOfflineFallback(
    query: string,
    lookupKey: string,
    reason: string,
  ): Promise<LookupResult | null> {
    try {
      const entry: DictionaryEntry = await this.offlineProvider.lookup(lookupKey);
      return {
        ok: true,
        entry: {
          ...entry,
          query,
          retrievedFrom: 'offline',
          fallbackUsed: true,
          fallbackReason: reason,
        },
      };
    } catch (offlineErr) {
      // If offline DB itself is corrupted or quota-exceeded, surface that clearly only if online wasn't a clean NOT_FOUND
      if (
        offlineErr instanceof DictionaryError &&
        (offlineErr.code === 'OFFLINE_DICT_CORRUPTED' ||
          offlineErr.code === 'STORAGE_QUOTA_EXCEEDED')
      ) {
        return toErrorResult(query, offlineErr, false);
      }
      return null;
    }
  }
}

function describeFallbackReason(code: string): string {
  switch (code) {
    case 'NETWORK_ERROR':
      return 'Online service unreachable — served from offline dictionary.';
    case 'TIMEOUT':
      return 'Online request timed out — served from offline dictionary.';
    case 'RATE_LIMITED':
      return 'Online rate limit reached — served from offline dictionary.';
    case 'NOT_FOUND':
      return 'Not found online — served from offline dictionary.';
    default:
      return 'Online service unavailable — served from offline dictionary.';
  }
}

function toErrorResult(query: string, err: unknown, isOfflineContext = false): LookupErrorResult {
  if (err instanceof DictionaryError) {
    return {
      ok: false,
      query,
      code: err.code,
      message: err.message,
      retryAfterSeconds: err.retryAfterSeconds,
      offlineHint:
        isOfflineContext && err.code === 'NOT_FOUND'
          ? 'Searched local offline dictionary only.'
          : undefined,
    };
  }
  return {
    ok: false,
    query,
    code: 'PROVIDER_ERROR',
    message: err instanceof Error ? err.message : 'An unexpected error occurred during lookup.',
  };
}
