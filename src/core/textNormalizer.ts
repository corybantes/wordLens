import { DictionaryError } from '../types/dictionary';

export const MAX_SELECTION_LENGTH = 80;
export const MAX_PHRASE_WORDS = 5;

export type NormalizedTextKind = 'word' | 'phrase';

export interface NormalizedLookupInput {
  raw: string;
  normalized: string;
  lookupKey: string;
  kind: NormalizedTextKind;
  wordCount: number;
}

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F]/g;
const SMART_APOSTROPHE_RE = /[\u2018\u2019\u201A\u201B\u2032\u02BC]/g;
const SMART_DASH_RE = /[\u2010\u2011\u2012\u2013\u2014]/g;
const EDGE_PUNCTUATION_RE =
  /^[\s"'`()[\]{}<>.,;:!?/\\|@#$%^&*+=~_–—…«»“”‘’]+|[\s"'`()[\]{}<>.,;:!?/\\|@#$%^&*+=~_–—…«»“”‘’]+$/g;
const URL_OR_EMAIL_RE = /(?:https?:\/\/|www\.|mailto:|@[\w.-]+\.[a-z]{2,})/i;
const CODE_SYNTAX_RE = /[{}<>[\]\\;`=/*_#]|::|=>|->|\(\)/;
const ALLOWED_ENGLISH_CHARS_RE =
  /^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'\- ]*[A-Za-zÀ-ÖØ-öø-ÿ]$|^[A-Za-zÀ-ÖØ-öø-ÿ]$/;
const HAS_ASCII_LETTER_RE = /[A-Za-z]/;

/**
 * Normalizes and validates user-selected text for English dictionary lookup.
 * Throws DictionaryError with a structured code when input is empty, too long,
 * or not a valid English word or short phrase.
 */
export function normalizeLookupText(rawInput: string): NormalizedLookupInput {
  if (typeof rawInput !== 'string') {
    throw new DictionaryError('INVALID_INPUT', 'Selected text must be a string.');
  }

  const cleanedRaw = rawInput
    .normalize('NFC')
    .replace(CONTROL_CHARS_RE, ' ')
    .replace(SMART_APOSTROPHE_RE, "'")
    .replace(SMART_DASH_RE, '-')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleanedRaw) {
    throw new DictionaryError('EMPTY_INPUT', 'Select an English word or short phrase to define.');
  }

  if (URL_OR_EMAIL_RE.test(cleanedRaw)) {
    throw new DictionaryError(
      'INVALID_INPUT',
      'URLs and email addresses cannot be looked up as dictionary entries.',
    );
  }

  // Strip surrounding punctuation while preserving inner apostrophes & hyphens.
  const stripped = cleanedRaw.replace(EDGE_PUNCTUATION_RE, '').replace(/\s+/g, ' ').trim();

  if (!stripped) {
    throw new DictionaryError('INVALID_INPUT', 'Selection contains only punctuation or symbols.');
  }

  if (stripped.length > MAX_SELECTION_LENGTH) {
    throw new DictionaryError(
      'TOO_LONG',
      `Selection is too long (${stripped.length} characters). Please select a single word or a short phrase (up to ${MAX_PHRASE_WORDS} words).`,
    );
  }

  if (CODE_SYNTAX_RE.test(stripped)) {
    throw new DictionaryError(
      'INVALID_INPUT',
      'Selection appears to contain unsupported symbols or code syntax.',
    );
  }

  // Collapse repeated hyphens/spaces and trim edge hyphens/apostrophes.
  const normalized = stripped
    .replace(/-{2,}/g, '-')
    .replace(/'{2,}/g, "'")
    .replace(/^['-]+|['-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized || !HAS_ASCII_LETTER_RE.test(normalized)) {
    throw new DictionaryError(
      'INVALID_INPUT',
      'Please select an English word or phrase containing alphabetic characters.',
    );
  }

  const words = normalized.split(' ').filter(Boolean);
  if (words.length > MAX_PHRASE_WORDS) {
    throw new DictionaryError(
      'TOO_LONG',
      `Selection has ${words.length} words. WordLens supports single words and short phrases up to ${MAX_PHRASE_WORDS} words.`,
    );
  }

  if (!ALLOWED_ENGLISH_CHARS_RE.test(normalized)) {
    throw new DictionaryError(
      'INVALID_INPUT',
      'WordLens currently supports English words and short phrases only.',
    );
  }

  return {
    raw: rawInput,
    normalized,
    lookupKey: normalized.toLowerCase(),
    kind: words.length === 1 ? 'word' : 'phrase',
    wordCount: words.length,
  };
}

/**
 * Lightweight predicate used by the selection icon to decide whether to appear.
 * Never throws; returns false for empty text, paragraphs, numbers, URLs, or symbols.
 */
export function isEligibleForSelectionIcon(rawInput: string): boolean {
  if (!rawInput || rawInput.length > MAX_SELECTION_LENGTH + 20) {
    return false;
  }
  try {
    const result = normalizeLookupText(rawInput);
    // Avoid showing the icon for accidental 1-letter highlights unless explicitly triggered via shortcut/menu
    return result.normalized.length >= 2;
  } catch {
    return false;
  }
}
