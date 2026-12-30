import { describe, expect, it } from 'vitest';
import {
  isEligibleForSelectionIcon,
  MAX_PHRASE_WORDS,
  MAX_SELECTION_LENGTH,
  normalizeLookupText,
} from '../../src/core/textNormalizer';
import { DictionaryError } from '../../src/types/dictionary';

describe('textNormalizer', () => {
  it('normalizes single words and strips surrounding punctuation', () => {
    const res = normalizeLookupText('  “Ephemeral”,  ');
    expect(res.normalized).toBe('Ephemeral');
    expect(res.lookupKey).toBe('ephemeral');
    expect(res.kind).toBe('word');
    expect(res.wordCount).toBe(1);
  });

  it('preserves internal hyphens and smart apostrophes', () => {
    expect(normalizeLookupText('well–known!').lookupKey).toBe('well-known');
    expect(normalizeLookupText('don’t').lookupKey).toBe("don't");
    expect(normalizeLookupText('(state-of-the-art).').lookupKey).toBe('state-of-the-art');
  });

  it('distinguishes short multi-word phrases from single words', () => {
    const res = normalizeLookupText('  ice   \n\t cream  ');
    expect(res.normalized).toBe('ice cream');
    expect(res.kind).toBe('phrase');
    expect(res.wordCount).toBe(2);
  });

  it('supports English accented loanwords', () => {
    const res = normalizeLookupText('naïve');
    expect(res.normalized).toBe('naïve');
    expect(res.kind).toBe('word');
  });

  it('rejects empty and whitespace-only selections', () => {
    expect(() => normalizeLookupText('')).toThrowError(DictionaryError);
    try {
      normalizeLookupText('   \n\t  ');
    } catch (err) {
      expect((err as DictionaryError).code).toBe('EMPTY_INPUT');
    }
  });

  it('rejects selections exceeding max character length or max phrase words', () => {
    const longWord = 'a'.repeat(MAX_SELECTION_LENGTH + 5);
    expect(() => normalizeLookupText(longWord)).toThrowError(/too long/i);

    const paragraph = Array(MAX_PHRASE_WORDS + 2)
      .fill('word')
      .join(' ');
    try {
      normalizeLookupText(paragraph);
      expect.unreachable('Should throw TOO_LONG');
    } catch (err) {
      expect((err as DictionaryError).code).toBe('TOO_LONG');
    }
  });

  it('rejects URLs, emails, numbers, punctuation-only, code syntax, and non-Latin text', () => {
    const invalidCases = [
      'https://example.com/word',
      'user@example.com',
      '123456',
      '!!!...???',
      'foo() => bar',
      'const x = 1;',
      'こんにちは',
      'مرحبا',
    ];
    for (const sample of invalidCases) {
      try {
        normalizeLookupText(sample);
        expect.unreachable(`Expected "${sample}" to fail validation`);
      } catch (err) {
        expect(err).toBeInstanceOf(DictionaryError);
        expect((err as DictionaryError).code).toBe('INVALID_INPUT');
      }
    }
  });

  it('handles hyphenated compounds, possessives, Unicode quotes, and exact length boundaries', () => {
    expect(normalizeLookupText('mother-in-law').lookupKey).toBe('mother-in-law');
    expect(normalizeLookupText('well-being').lookupKey).toBe('well-being');
    expect(normalizeLookupText("mother's").lookupKey).toBe("mother's");
    expect(normalizeLookupText('«ephemeral»').lookupKey).toBe('ephemeral');
    expect(normalizeLookupText('…serendipity…').lookupKey).toBe('serendipity');

    // Exact 5-word phrase passes; 6-word phrase fails
    const fiveWords = normalizeLookupText('one two three four five');
    expect(fiveWords.kind).toBe('phrase');
    expect(fiveWords.wordCount).toBe(5);
    expect(() => normalizeLookupText('one two three four five six')).toThrowError(DictionaryError);

    // Exact 80-char boundary passes; 81 chars fails
    const exact80 = 'a'.repeat(MAX_SELECTION_LENGTH);
    expect(normalizeLookupText(exact80).normalized.length).toBe(MAX_SELECTION_LENGTH);
    expect(() => normalizeLookupText('a'.repeat(MAX_SELECTION_LENGTH + 1))).toThrowError(
      DictionaryError,
    );
  });

  it('isEligibleForSelectionIcon filters out 1-char selections and paragraphs cleanly', () => {
    expect(isEligibleForSelectionIcon('serendipity')).toBe(true);
    expect(isEligibleForSelectionIcon('black hole')).toBe(true);
    expect(isEligibleForSelectionIcon('a')).toBe(false);
    expect(isEligibleForSelectionIcon('   ')).toBe(false);
    expect(isEligibleForSelectionIcon('https://mozilla.org')).toBe(false);
    expect(isEligibleForSelectionIcon('one two three four five six seven')).toBe(false);
  });
});
