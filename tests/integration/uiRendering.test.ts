import { describe, expect, it, vi } from 'vitest';
import { FloatingPopupController } from '../../src/content/floatingPopup';
import { SelectionIconController } from '../../src/content/selectionIcon';
import { normalizeFreeDictionaryApiPayload } from '../../src/providers/freeDictionaryApi';
import type { LookupResult } from '../../src/types/dictionary';
import { DEFAULT_SETTINGS } from '../../src/types/settings';
import { renderLoadingView, renderLookupResult } from '../../src/ui/definitionView';

describe('UI rendering, XSS protection, and Shadow DOM controls', () => {
  it('renders definitions safely via textContent and neutralizes XSS payloads', () => {
    const xssPayload = [
      {
        word: '<img src=x onerror="window.__xss=1">',
        phonetic: '<script>window.__xss=2</script>',
        phonetics: [{ audio: 'javascript:alert(1)' }],
        meanings: [
          {
            partOfSpeech: '<b>noun</b>',
            definitions: [
              {
                definition: '<svg onload="alert(1)">Safe definition text',
                example: '<iframe src="javascript:alert(1)"></iframe>',
                synonyms: ['<script>bad</script>'],
              },
            ],
          },
        ],
        sourceUrls: ['javascript:alert(2)'],
      },
    ];

    const normalized = normalizeFreeDictionaryApiPayload('xss-test', xssPayload);
    const container = document.createElement('div');
    renderLookupResult(
      container,
      { ok: true, entry: normalized },
      { display: DEFAULT_SETTINGS.display },
    );

    // Zero executable HTML elements should ever be created
    expect(container.querySelectorAll('script, img, iframe, svg')).toHaveLength(0);
    // Malicious source URL should be stripped, falling back to safe HTTPS URL
    const link = container.querySelector('a');
    expect(link?.href).toBe('https://dictionaryapi.dev/');
    // Raw strings appear strictly as harmless literal text
    expect(container.textContent).toContain('<svg onload="alert(1)">Safe definition text');

    // Render-boundary defense-in-depth (DEF-014): malicious URLs passed directly into renderLookupResult
    const directUnsafeEntry: LookupResult = {
      ok: true,
      entry: {
        word: 'test',
        query: 'test',
        phonetics: [{ text: '/tɛst/', audioUrl: 'javascript:alert(99)' }],
        meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'safe', synonyms: [] }] }],
        source: {
          id: 'free-dictionary-api',
          name: 'Evil',
          url: 'javascript:alert(100)',
          license: 'Test',
          attribution: 'Test',
        },
        retrievedFrom: 'online',
        fetchedAt: Date.now(),
      },
    };
    renderLookupResult(container, directUnsafeEntry, { display: DEFAULT_SETTINGS.display });
    expect(container.querySelector('.wl-audio-btn')).toBeNull();
    expect(container.querySelector('a')).toBeNull();

    // XSS payloads in API error messages and query fields must render safely as text only
    renderLookupResult(container, {
      ok: false,
      query: '<script>window.__xss=3</script>',
      code: 'PROVIDER_ERROR',
      message: '<img src=x onerror="window.__xss=4">Service error',
      offlineHint: '<svg onload="window.__xss=5">Hint',
    });
    expect(container.querySelectorAll('script, img, svg, iframe')).toHaveLength(0);
    expect(container.textContent).toContain('Service error');
  });

  it('renders loading, expand-more, synonym click, and error states properly', () => {
    const container = document.createElement('div');
    renderLoadingView(container, 'ephemeral');
    expect(container.textContent).toContain('Looking up “ephemeral”');

    const onLookupWord = vi.fn();
    const success: LookupResult = {
      ok: true,
      entry: {
        word: 'lucid',
        query: 'lucid',
        phonetic: '/ˈluːsɪd/',
        phonetics: [{ text: '/ˈluːsɪd/' }],
        meanings: [
          {
            partOfSpeech: 'adjective',
            definitions: [
              {
                definition: 'Primary concise meaning.',
                example: 'A lucid speech.',
                synonyms: ['clear'],
              },
              { definition: 'Secondary meaning.', synonyms: [] },
              { definition: 'Third expandable meaning.', synonyms: [] },
            ],
          },
        ],
        source: {
          id: 'free-dictionary-api',
          name: 'Free Dictionary API',
          url: 'https://dictionaryapi.dev/',
          license: 'CC BY-SA 3.0',
          attribution: 'Source: Free Dictionary API',
        },
        retrievedFrom: 'online',
        fetchedAt: Date.now(),
      },
    };

    renderLookupResult(container, success, {
      display: { ...DEFAULT_SETTINGS.display, maxDefinitionsPerPos: 2 },
      callbacks: { onLookupWord },
    });

    expect(container.querySelectorAll('.wl-def-item')).toHaveLength(2);
    const expandBtn = container.querySelector('.wl-expand-btn') as HTMLButtonElement;
    expect(expandBtn).not.toBeNull();
    expandBtn.click();
    expect(container.querySelectorAll('.wl-def-item')).toHaveLength(3);

    const synPill = container.querySelector('.wl-syn-pill') as HTMLButtonElement;
    synPill.click();
    expect(onLookupWord).toHaveBeenCalledWith('clear');

    // Rate-limited error state
    renderLookupResult(container, {
      ok: false,
      query: 'lucid',
      code: 'RATE_LIMITED',
      message: 'Rate limit reached.',
      retryAfterSeconds: 45,
    });
    expect(container.textContent).toContain('Rate limit reached');
    expect(container.textContent).toContain('45 seconds');
  });

  it('mounts FloatingPopupController and SelectionIconController in isolated Shadow DOM with dark/light theme', () => {
    const onTrigger = vi.fn();
    const icon = new SelectionIconController(onTrigger);
    const rect = new DOMRect(100, 100, 60, 20);
    icon.show('ephemeral', rect, 'dark');

    const iconHost = document.getElementById('wordlens-selection-icon-host');
    expect(iconHost).not.toBeNull();
    expect(iconHost?.getAttribute('data-theme')).toBe('dark');
    const triggerBtn = iconHost?.shadowRoot?.querySelector('button');
    triggerBtn?.click();
    expect(onTrigger).toHaveBeenCalledWith('ephemeral', rect);
    icon.destroy();

    const focusTarget = document.createElement('button');
    focusTarget.textContent = 'Host Button';
    document.body.appendChild(focusTarget);
    focusTarget.focus();

    const popup = new FloatingPopupController({});
    popup.showLoading('ephemeral', rect, { ...DEFAULT_SETTINGS.display, theme: 'light' });
    const popupHost = document.getElementById('wordlens-floating-popup-host');
    const popupShell = popupHost?.shadowRoot?.querySelector('.wl-popup-shell');
    const popupStyleText = popupHost?.shadowRoot?.querySelector('style')?.textContent ?? '';
    expect(popupHost?.getAttribute('data-theme')).toBe('light');
    expect(popupShell?.getAttribute('data-theme')).toBe('light');
    // Verify Shadow DOM stylesheet uses :host([data-theme=...]) and explicit opaque backgrounds (Task 2 regression)
    expect(popupStyleText).toContain(":host([data-theme='light'])");
    expect(popupStyleText).toContain(":host([data-theme='dark'])");
    expect(popupStyleText).toContain('background-color: var(--wl-bg, #ffffff)');

    // Live theme switch updates both host and shell inside Shadow DOM
    popup.updateTheme('dark');
    expect(popupHost?.getAttribute('data-theme')).toBe('dark');
    expect(popupShell?.getAttribute('data-theme')).toBe('dark');

    expect(popup.isVisible()).toBe(true);
    popup.hide();
    expect(popup.isVisible()).toBe(false);
    // Focus should be restored to the previously focused host element on dismissal (DEF-007)
    expect(document.activeElement).toBe(focusTarget);
    popup.destroy();
    focusTarget.remove();
  });
});
