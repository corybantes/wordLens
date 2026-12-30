import { describe, expect, it } from 'vitest';
import {
  isExtensionPageSender,
  isPrivilegedRuntimeMessage,
  sanitizeSettingsPatch,
  validateRuntimeRequestMessage,
  validateTabMessage,
} from '../../src/core/messageValidator';

describe('messageValidator', () => {
  it('validates well-formed runtime request messages', () => {
    expect(
      validateRuntimeRequestMessage({
        type: 'LOOKUP_TEXT',
        text: 'ephemeral',
        trigger: 'keyboard',
      }),
    ).toEqual({
      type: 'LOOKUP_TEXT',
      text: 'ephemeral',
      trigger: 'keyboard',
    });

    expect(validateRuntimeRequestMessage({ type: 'GET_SETTINGS' })).toEqual({
      type: 'GET_SETTINGS',
    });
  });

  it('rejects malformed, oversized, or unknown runtime messages', () => {
    expect(validateRuntimeRequestMessage(null)).toBeNull();
    expect(validateRuntimeRequestMessage('string')).toBeNull();
    expect(validateRuntimeRequestMessage({ type: 'UNKNOWN_OP' })).toBeNull();
    expect(
      validateRuntimeRequestMessage({
        type: 'LOOKUP_TEXT',
        text: 'a'.repeat(1000),
        trigger: 'keyboard',
      }),
    ).toBeNull();
    expect(
      validateRuntimeRequestMessage({
        type: 'LOOKUP_TEXT',
        text: 'hello',
        trigger: 'evil-trigger',
      }),
    ).toBeNull();
    expect(
      validateRuntimeRequestMessage({
        type: 'IMPORT_OFFLINE_DICT',
        jsonText: '',
      }),
    ).toBeNull();
  });

  it('sanitizes settings patches and drops invalid enum or range values', () => {
    const patch = sanitizeSettingsPatch({
      enabled: false,
      presentationMode: 'invalid-mode',
      dictionarySource: 'offline-only',
      display: {
        theme: 'dark',
        maxDefinitionsPerPos: 99,
        showExamples: 'yes',
      },
    });
    expect(patch).toEqual({
      enabled: false,
      dictionarySource: 'offline-only',
      display: {
        theme: 'dark',
      },
    });
  });

  it('enforces privileged message origin boundaries', () => {
    expect(isPrivilegedRuntimeMessage('UPDATE_SETTINGS')).toBe(true);
    expect(isPrivilegedRuntimeMessage('CLEAR_CACHE')).toBe(true);
    expect(isPrivilegedRuntimeMessage('IMPORT_OFFLINE_DICT')).toBe(true);
    expect(isPrivilegedRuntimeMessage('LOOKUP_TEXT')).toBe(false);
    expect(isPrivilegedRuntimeMessage('GET_SETTINGS')).toBe(false);

    expect(
      isExtensionPageSender(
        { id: 'ext-123', url: 'moz-extension://abc/options.html' },
        'ext-123',
        'moz-extension://abc/',
      ),
    ).toBe(true);

    // Reject content script sender coming from https://evil.com
    expect(
      isExtensionPageSender(
        { id: 'ext-123', url: 'https://evil.com/page' },
        'ext-123',
        'moz-extension://abc/',
      ),
    ).toBe(false);

    // Reject wrong extension ID
    expect(
      isExtensionPageSender(
        { id: 'other-ext', url: 'moz-extension://abc/options.html' },
        'ext-123',
        'moz-extension://abc/',
      ),
    ).toBe(false);
  });

  it('validates tab messages safely', () => {
    expect(validateTabMessage({ type: 'CONTENT_SHOW_LOADING', query: 'word' })).toEqual({
      type: 'CONTENT_SHOW_LOADING',
      query: 'word',
    });
    expect(validateTabMessage({ type: 'CONTENT_SHOW_RESULT', result: {} })).toBeNull();
    expect(validateTabMessage({ type: 'BOGUS' })).toBeNull();
  });
});
