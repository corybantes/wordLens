import { sanitizeAudioUrl, sanitizeHttpsUrl } from '../core/sanitizer';
import type { DictionaryEntry, LookupErrorResult, LookupResult } from '../types/dictionary';
import { DEFAULT_SETTINGS, type DisplaySettings } from '../types/settings';

export interface DefinitionViewCallbacks {
  onLookupWord?: (word: string) => void;
  onOpenSettings?: () => void;
  onPlayAudio?: (audioUrl: string) => void;
}

export interface RenderStateOptions {
  display?: DisplaySettings;
  fallbackNotice?: string;
  callbacks?: DefinitionViewCallbacks;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function clearElement(container: HTMLElement): void {
  while (container.firstChild) {
    container.removeChild(container.firstChild);
  }
}

export function renderIdleView(container: HTMLElement, hintText?: string): void {
  clearElement(container);
  const box = el('div', 'wl-state-box');
  box.appendChild(el('p', 'wl-state-title', 'Ready to define English words'));
  box.appendChild(
    el(
      'p',
      'wl-state-text',
      hintText ??
        'Select any English word or short phrase on a webpage, then press Alt+Shift+D, right-click "Define selection", or click the WordLens selection icon.',
    ),
  );
  container.appendChild(box);
}

export function renderLoadingView(container: HTMLElement, query: string): void {
  clearElement(container);
  const row = el('div', 'wl-loading-row');
  row.setAttribute('role', 'status');
  row.setAttribute('aria-live', 'polite');
  const spinner = el('span', 'wl-spinner');
  spinner.setAttribute('aria-hidden', 'true');
  row.appendChild(spinner);
  row.appendChild(el('span', undefined, `Looking up “${query}”…`));
  container.appendChild(row);
}

export function renderLookupResult(
  container: HTMLElement,
  result: LookupResult,
  options?: RenderStateOptions,
): void {
  clearElement(container);
  const display = options?.display ?? DEFAULT_SETTINGS.display;

  if (!result.ok) {
    renderErrorView(container, result, options?.callbacks);
    return;
  }

  renderSuccessView(container, result.entry, display, options?.fallbackNotice, options?.callbacks);
}

function renderSuccessView(
  container: HTMLElement,
  entry: DictionaryEntry,
  display: DisplaySettings,
  fallbackNotice?: string,
  callbacks?: DefinitionViewCallbacks,
): void {
  const root = el('div', 'wl-def-root');

  // Header: word, phonetic, audio button, origin badge
  const header = el('div', 'wl-def-header');
  const wordRow = el('div', 'wl-def-word-row');
  wordRow.appendChild(el('h2', 'wl-def-word', entry.word));

  if (display.showPhonetics && entry.phonetic) {
    wordRow.appendChild(el('span', 'wl-def-phonetic', entry.phonetic));
  }

  const audioPhonetic = display.showAudio
    ? entry.phonetics.find((p) => Boolean(sanitizeAudioUrl(p.audioUrl)))
    : undefined;
  const safeAudioUrl = audioPhonetic ? sanitizeAudioUrl(audioPhonetic.audioUrl) : undefined;
  if (safeAudioUrl) {
    const audioBtn = el('button', 'wl-audio-btn', 'Listen');
    audioBtn.type = 'button';
    audioBtn.setAttribute('aria-label', `Play pronunciation for ${entry.word}`);
    audioBtn.addEventListener('click', () => {
      if (callbacks?.onPlayAudio) {
        callbacks.onPlayAudio(safeAudioUrl);
        return;
      }
      playPronunciationAudio(safeAudioUrl, audioBtn);
    });
    wordRow.appendChild(audioBtn);
  }

  header.appendChild(wordRow);

  const badgeRow = el('div', 'wl-badge-row');
  const originBadge = createOriginBadge(entry.retrievedFrom);
  badgeRow.appendChild(originBadge);
  header.appendChild(badgeRow);
  root.appendChild(header);

  // Show stem match note if offline matched base lemma
  if (entry.query.toLowerCase() !== entry.word.toLowerCase()) {
    root.appendChild(
      el(
        'div',
        'wl-state-text',
        `Matched base entry “${entry.word}” for selection “${entry.query}”.`,
      ),
    );
  }

  // Fallback or notice banner
  const noticeMsg = fallbackNotice ?? (entry.fallbackUsed ? entry.fallbackReason : undefined);
  if (noticeMsg) {
    root.appendChild(el('div', 'wl-notice', noticeMsg));
  }

  // Meaning groups
  const maxPerPos = Math.max(1, Math.min(5, display.maxDefinitionsPerPos));
  entry.meanings.forEach((meaning, groupIdx) => {
    const groupEl = el('section', 'wl-meaning-group');
    groupEl.appendChild(el('div', 'wl-pos', meaning.partOfSpeech));

    const list = el('ol', 'wl-def-list');
    const initialDefs = meaning.definitions.slice(0, maxPerPos);
    const extraDefs = meaning.definitions.slice(maxPerPos);

    const appendDefItem = (defItem: (typeof meaning.definitions)[number], isPrimary: boolean) => {
      const li = el('li', 'wl-def-item');
      const defSpan = el('span', isPrimary ? 'wl-def-primary' : undefined, defItem.definition);
      li.appendChild(defSpan);

      if (display.showExamples && defItem.example) {
        li.appendChild(el('p', 'wl-example', `“${defItem.example}”`));
      }

      if (display.showSynonyms && defItem.synonyms.length > 0) {
        const synRow = el('div', 'wl-synonyms');
        synRow.appendChild(el('span', 'wl-syn-label', 'Synonyms:'));
        for (const syn of defItem.synonyms.slice(0, 5)) {
          const pill = el('button', 'wl-syn-pill', syn);
          pill.type = 'button';
          pill.addEventListener('click', () => callbacks?.onLookupWord?.(syn));
          synRow.appendChild(pill);
        }
        li.appendChild(synRow);
      }

      list.appendChild(li);
    };

    initialDefs.forEach((d, idx) => appendDefItem(d, groupIdx === 0 && idx === 0));
    groupEl.appendChild(list);

    if (extraDefs.length > 0) {
      let expanded = false;
      const expandBtn = el(
        'button',
        'wl-expand-btn',
        `Show ${extraDefs.length} more ${extraDefs.length === 1 ? 'definition' : 'definitions'}`,
      );
      expandBtn.type = 'button';
      expandBtn.setAttribute('aria-expanded', 'false');
      expandBtn.addEventListener('click', () => {
        if (expanded) {
          return;
        }
        expanded = true;
        extraDefs.forEach((d) => appendDefItem(d, false));
        expandBtn.remove();
      });
      groupEl.appendChild(expandBtn);
    }

    root.appendChild(groupEl);
  });

  // Attribution footer
  if (display.showAttribution) {
    const footer = el('footer', 'wl-attribution');
    footer.appendChild(el('span', undefined, entry.source.attribution));
    const safeSourceUrl = sanitizeHttpsUrl(entry.source.url);
    if (safeSourceUrl) {
      const link = el('a', undefined, entry.source.name);
      link.href = safeSourceUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      footer.appendChild(link);
    }
    root.appendChild(footer);
  }

  container.appendChild(root);
}

function createOriginBadge(origin: DictionaryEntry['retrievedFrom']): HTMLElement {
  if (origin === 'offline') {
    return el('span', 'wl-badge wl-badge-offline', 'Offline');
  }
  if (origin === 'cache') {
    return el('span', 'wl-badge wl-badge-cache', 'Cached');
  }
  return el('span', 'wl-badge wl-badge-online', 'Online');
}

function renderErrorView(
  container: HTMLElement,
  err: LookupErrorResult,
  callbacks?: DefinitionViewCallbacks,
): void {
  const isWarning =
    err.code === 'NOT_FOUND' ||
    err.code === 'EMPTY_INPUT' ||
    err.code === 'TOO_LONG' ||
    err.code === 'INVALID_INPUT' ||
    err.code === 'RATE_LIMITED' ||
    err.code === 'EXTENSION_DISABLED';

  const box = el('div', `wl-state-box ${isWarning ? 'wl-state-warn' : 'wl-state-error'}`);
  box.setAttribute('role', 'alert');

  const titleMap: Record<LookupErrorResult['code'], string> = {
    EMPTY_INPUT: 'No text selected',
    TOO_LONG: 'Selection too long',
    INVALID_INPUT: 'Unsupported selection',
    NOT_FOUND: err.query ? `No definition for “${err.query}”` : 'Word not found',
    OFFLINE_NO_NETWORK: 'Offline mode',
    OFFLINE_DICT_UNAVAILABLE: 'Offline dictionary unavailable',
    OFFLINE_DICT_CORRUPTED: 'Offline dictionary needs repair',
    STORAGE_QUOTA_EXCEEDED: 'Browser storage full',
    RATE_LIMITED: 'Rate limit reached',
    TIMEOUT: 'Request timed out',
    NETWORK_ERROR: 'Network unavailable',
    PROVIDER_ERROR: 'Dictionary service error',
    EXTENSION_DISABLED: 'WordLens is paused',
  };

  box.appendChild(el('p', 'wl-state-title', titleMap[err.code] ?? 'Lookup failed'));
  box.appendChild(el('p', 'wl-state-text', err.message));

  if (err.retryAfterSeconds) {
    box.appendChild(
      el('p', 'wl-state-text', `Retry available in ~${err.retryAfterSeconds} seconds.`),
    );
  }

  if (err.offlineHint) {
    box.appendChild(el('p', 'wl-state-text', err.offlineHint));
  }

  if (
    callbacks?.onOpenSettings &&
    (err.code === 'EXTENSION_DISABLED' ||
      err.code === 'OFFLINE_DICT_CORRUPTED' ||
      err.code === 'OFFLINE_DICT_UNAVAILABLE' ||
      err.code === 'STORAGE_QUOTA_EXCEEDED')
  ) {
    const btn = el('button', 'wl-btn', 'Open WordLens Settings');
    btn.type = 'button';
    btn.addEventListener('click', () => callbacks.onOpenSettings?.());
    box.appendChild(btn);
  }

  container.appendChild(box);
}

function playPronunciationAudio(audioUrl: string, button: HTMLButtonElement): void {
  const originalLabel = button.textContent ?? 'Listen';
  button.disabled = true;
  button.textContent = 'Playing…';
  const reset = () => {
    button.disabled = false;
    button.textContent = originalLabel;
  };
  const showUnavailable = () => {
    button.disabled = false;
    button.textContent = 'Unavailable';
    button.title = 'Pronunciation audio could not be played in this context.';
    window.setTimeout(() => {
      if (button.textContent === 'Unavailable') {
        button.textContent = originalLabel;
      }
    }, 2000);
  };
  try {
    const audio = new Audio(audioUrl);
    audio.addEventListener('ended', reset, { once: true });
    audio.addEventListener('error', showUnavailable, { once: true });
    void audio.play().catch(showUnavailable);
  } catch {
    showUnavailable();
  }
}
