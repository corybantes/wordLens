import { describe, expect, it } from 'vitest';
import { sanitizeAudioUrl, sanitizeHttpsUrl, sanitizePlainText } from '../../src/core/sanitizer';

describe('sanitizer', () => {
  it('strips control characters and normalizes whitespace in plain text', () => {
    expect(sanitizePlainText('hello\u0000\u0007   world\t\n!')).toBe('hello world !');
    expect(sanitizePlainText(null)).toBe('');
    expect(sanitizePlainText(42)).toBe('');
  });

  it('truncates excessively long text cleanly with ellipsis', () => {
    const res = sanitizePlainText('a'.repeat(50), 10);
    expect(res.length).toBe(10);
    expect(res.endsWith('…')).toBe(true);
  });

  it('only allows valid HTTPS URLs and upgrades protocol-relative URLs', () => {
    expect(sanitizeHttpsUrl('https://en.wiktionary.org/wiki/test')).toBe(
      'https://en.wiktionary.org/wiki/test',
    );
    expect(sanitizeHttpsUrl('//ssl.gstatic.com/audio/test.mp3')).toBe(
      'https://ssl.gstatic.com/audio/test.mp3',
    );
    expect(sanitizeHttpsUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeHttpsUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(sanitizeHttpsUrl('http://insecure.example.com/test')).toBeUndefined();
    expect(sanitizeHttpsUrl('file:///etc/passwd')).toBeUndefined();
    expect(sanitizeHttpsUrl('not a url')).toBeUndefined();
  });

  it('validates HTTPS audio URLs by extension', () => {
    expect(
      sanitizeAudioUrl('https://api.dictionaryapi.dev/media/pronunciations/en/hello.mp3'),
    ).toBe('https://api.dictionaryapi.dev/media/pronunciations/en/hello.mp3');
    expect(sanitizeAudioUrl('https://upload.wikimedia.org/test.ogg')).toBe(
      'https://upload.wikimedia.org/test.ogg',
    );
    expect(sanitizeAudioUrl('https://evil.example.com/script.js')).toBeUndefined();
    expect(sanitizeAudioUrl('javascript:alert(1).mp3')).toBeUndefined();
  });
});
