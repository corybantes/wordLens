import type { ActivationTrigger, RuntimeRequestMessage, TabMessage } from '../types/messages';
import type {
  DictionarySourceMode,
  OnlineProviderId,
  PresentationMode,
  ThemePreference,
  UserSettings,
} from '../types/settings';

const VALID_TRIGGERS = new Set<ActivationTrigger>([
  'keyboard',
  'context-menu',
  'selection-icon',
  'manual',
]);

const VALID_PRESENTATION_MODES = new Set<PresentationMode>(['floating', 'sidebar', 'popup']);
const VALID_SOURCE_MODES = new Set<DictionarySourceMode>([
  'auto',
  'online-first',
  'offline-only',
  'online-with-fallback',
]);
const VALID_ONLINE_PROVIDERS = new Set<OnlineProviderId>([
  'free-dictionary-api',
  'freedictionaryapi-com',
]);
const VALID_THEMES = new Set<ThemePreference>(['system', 'light', 'dark']);

const MAX_LOOKUP_PAYLOAD_LENGTH = 500;
const MAX_IMPORT_JSON_BYTES = 35 * 1024 * 1024; // 35 MB safety cap

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates and sanitizes a partial UserSettings patch coming from UI or storage.
 */
export function sanitizeSettingsPatch(input: unknown): Partial<UserSettings> | null {
  if (!isRecord(input)) {
    return null;
  }

  const patch: Partial<UserSettings> = {};

  if (typeof input.enabled === 'boolean') {
    patch.enabled = input.enabled;
  }

  if (isRecord(input.activations)) {
    const act: Partial<UserSettings['activations']> = {};
    if (typeof input.activations.keyboard === 'boolean') {
      act.keyboard = input.activations.keyboard;
    }
    if (typeof input.activations.contextMenu === 'boolean') {
      act.contextMenu = input.activations.contextMenu;
    }
    if (typeof input.activations.selectionIcon === 'boolean') {
      act.selectionIcon = input.activations.selectionIcon;
    }
    if (Object.keys(act).length > 0) {
      patch.activations = act as UserSettings['activations'];
    }
  }

  if (
    typeof input.presentationMode === 'string' &&
    VALID_PRESENTATION_MODES.has(input.presentationMode as PresentationMode)
  ) {
    patch.presentationMode = input.presentationMode as PresentationMode;
  }

  if (
    typeof input.dictionarySource === 'string' &&
    VALID_SOURCE_MODES.has(input.dictionarySource as DictionarySourceMode)
  ) {
    patch.dictionarySource = input.dictionarySource as DictionarySourceMode;
  }

  if (
    typeof input.onlineProvider === 'string' &&
    VALID_ONLINE_PROVIDERS.has(input.onlineProvider as OnlineProviderId)
  ) {
    patch.onlineProvider = input.onlineProvider as OnlineProviderId;
  }

  if (isRecord(input.display)) {
    const disp: Partial<UserSettings['display']> = {};
    if (
      typeof input.display.theme === 'string' &&
      VALID_THEMES.has(input.display.theme as ThemePreference)
    ) {
      disp.theme = input.display.theme as ThemePreference;
    }
    if (typeof input.display.showPhonetics === 'boolean') {
      disp.showPhonetics = input.display.showPhonetics;
    }
    if (typeof input.display.showAudio === 'boolean') {
      disp.showAudio = input.display.showAudio;
    }
    if (typeof input.display.showExamples === 'boolean') {
      disp.showExamples = input.display.showExamples;
    }
    if (typeof input.display.showSynonyms === 'boolean') {
      disp.showSynonyms = input.display.showSynonyms;
    }
    if (typeof input.display.showAttribution === 'boolean') {
      disp.showAttribution = input.display.showAttribution;
    }
    if (
      typeof input.display.maxDefinitionsPerPos === 'number' &&
      Number.isInteger(input.display.maxDefinitionsPerPos) &&
      input.display.maxDefinitionsPerPos >= 1 &&
      input.display.maxDefinitionsPerPos <= 5
    ) {
      disp.maxDefinitionsPerPos = input.display.maxDefinitionsPerPos;
    }
    if (Object.keys(disp).length > 0) {
      patch.display = disp as UserSettings['display'];
    }
  }

  return patch;
}

/**
 * Runtime validator for all messages sent to the background script.
 * Returns null if the message is malformed, unknown, or exceeds bounds.
 */
export function validateRuntimeRequestMessage(raw: unknown): RuntimeRequestMessage | null {
  if (!isRecord(raw) || typeof raw.type !== 'string') {
    return null;
  }

  switch (raw.type) {
    case 'LOOKUP_TEXT': {
      if (
        typeof raw.text !== 'string' ||
        raw.text.length > MAX_LOOKUP_PAYLOAD_LENGTH ||
        typeof raw.trigger !== 'string' ||
        !VALID_TRIGGERS.has(raw.trigger as ActivationTrigger)
      ) {
        return null;
      }
      return {
        type: 'LOOKUP_TEXT',
        text: raw.text,
        trigger: raw.trigger as ActivationTrigger,
      };
    }

    case 'GET_SETTINGS':
    case 'RESET_SETTINGS':
    case 'GET_LAST_LOOKUP':
    case 'GET_CACHE_STATS':
    case 'CLEAR_CACHE':
    case 'GET_OFFLINE_STATUS':
    case 'REBUILD_OFFLINE_DICT':
    case 'OPEN_OPTIONS':
      return { type: raw.type };

    case 'UPDATE_SETTINGS': {
      const patch = sanitizeSettingsPatch(raw.patch);
      if (!patch) {
        return null;
      }
      return { type: 'UPDATE_SETTINGS', patch };
    }

    case 'IMPORT_OFFLINE_DICT': {
      if (
        typeof raw.jsonText !== 'string' ||
        raw.jsonText.length === 0 ||
        raw.jsonText.length > MAX_IMPORT_JSON_BYTES
      ) {
        return null;
      }
      return { type: 'IMPORT_OFFLINE_DICT', jsonText: raw.jsonText };
    }

    case 'OPEN_SIDEBAR_WITH_TEXT': {
      if (typeof raw.text !== 'string' || raw.text.length > MAX_LOOKUP_PAYLOAD_LENGTH) {
        return null;
      }
      return { type: 'OPEN_SIDEBAR_WITH_TEXT', text: raw.text };
    }

    default:
      return null;
  }
}

export function isPrivilegedRuntimeMessage(type: RuntimeRequestMessage['type']): boolean {
  return (
    type === 'UPDATE_SETTINGS' ||
    type === 'RESET_SETTINGS' ||
    type === 'GET_CACHE_STATS' ||
    type === 'CLEAR_CACHE' ||
    type === 'REBUILD_OFFLINE_DICT' ||
    type === 'IMPORT_OFFLINE_DICT'
  );
}

export function isExtensionPageSender(
  sender: { id?: string; url?: string },
  expectedExtensionId: string,
  extensionBaseUrl: string,
): boolean {
  if (!sender.id || sender.id !== expectedExtensionId) {
    return false;
  }
  if (!sender.url || !sender.url.startsWith(extensionBaseUrl)) {
    return false;
  }
  return true;
}

/**
 * Runtime validator for messages received by content scripts from the background script.
 */
export function validateTabMessage(raw: unknown): TabMessage | null {
  if (!isRecord(raw) || typeof raw.type !== 'string') {
    return null;
  }

  switch (raw.type) {
    case 'CONTENT_TRIGGER_LOOKUP': {
      if (
        typeof raw.trigger !== 'string' ||
        !VALID_TRIGGERS.has(raw.trigger as ActivationTrigger)
      ) {
        return null;
      }
      if (
        raw.text !== undefined &&
        (typeof raw.text !== 'string' || raw.text.length > MAX_LOOKUP_PAYLOAD_LENGTH)
      ) {
        return null;
      }
      return {
        type: 'CONTENT_TRIGGER_LOOKUP',
        trigger: raw.trigger as ActivationTrigger,
        text: raw.text,
      };
    }

    case 'CONTENT_SHOW_LOADING': {
      if (typeof raw.query !== 'string' || raw.query.length > MAX_LOOKUP_PAYLOAD_LENGTH) {
        return null;
      }
      return { type: 'CONTENT_SHOW_LOADING', query: raw.query };
    }

    case 'CONTENT_SHOW_RESULT': {
      if (!isRecord(raw.result) || typeof raw.result.ok !== 'boolean') {
        return null;
      }
      return raw as TabMessage;
    }

    case 'CONTENT_SETTINGS_UPDATED': {
      if (!isRecord(raw.settings) || typeof raw.settings.enabled !== 'boolean') {
        return null;
      }
      return raw as TabMessage;
    }

    default:
      return null;
  }
}
