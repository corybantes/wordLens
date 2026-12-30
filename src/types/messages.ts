import type { LookupResult, OfflineDictionaryStatus } from './dictionary';
import type { UserSettings } from './settings';

export type ActivationTrigger = 'keyboard' | 'context-menu' | 'selection-icon' | 'manual';

export interface CacheStats {
  entryCount: number;
  estimatedBytes: number;
  maxEntries: number;
  ttlMs: number;
}

export interface LastLookupState {
  query: string;
  loading: boolean;
  result?: LookupResult;
  trigger: ActivationTrigger;
  timestamp: number;
  fallbackNotice?: string;
}

export type RuntimeRequestMessage =
  | {
      type: 'LOOKUP_TEXT';
      text: string;
      trigger: ActivationTrigger;
    }
  | {
      type: 'GET_SETTINGS';
    }
  | {
      type: 'UPDATE_SETTINGS';
      patch: Partial<UserSettings>;
    }
  | {
      type: 'RESET_SETTINGS';
    }
  | {
      type: 'GET_LAST_LOOKUP';
    }
  | {
      type: 'GET_CACHE_STATS';
    }
  | {
      type: 'CLEAR_CACHE';
    }
  | {
      type: 'GET_OFFLINE_STATUS';
    }
  | {
      type: 'REBUILD_OFFLINE_DICT';
    }
  | {
      type: 'IMPORT_OFFLINE_DICT';
      jsonText: string;
    }
  | {
      type: 'OPEN_OPTIONS';
    }
  | {
      type: 'OPEN_SIDEBAR_WITH_TEXT';
      text: string;
    };

export type TabMessage =
  | {
      type: 'CONTENT_TRIGGER_LOOKUP';
      trigger: ActivationTrigger;
      text?: string;
    }
  | {
      type: 'CONTENT_SHOW_LOADING';
      query: string;
    }
  | {
      type: 'CONTENT_SHOW_RESULT';
      result: LookupResult;
    }
  | {
      type: 'CONTENT_SETTINGS_UPDATED';
      settings: UserSettings;
    };

export type SidebarBroadcastMessage = {
  type: 'LAST_LOOKUP_UPDATED';
  state: LastLookupState;
};

export interface RuntimeResponseMap {
  LOOKUP_TEXT: LookupResult;
  GET_SETTINGS: { settings: UserSettings };
  UPDATE_SETTINGS: { settings: UserSettings };
  RESET_SETTINGS: { settings: UserSettings };
  GET_LAST_LOOKUP: { state: LastLookupState | null };
  GET_CACHE_STATS: { stats: CacheStats };
  CLEAR_CACHE: { cleared: true };
  GET_OFFLINE_STATUS: { status: OfflineDictionaryStatus };
  REBUILD_OFFLINE_DICT: { status: OfflineDictionaryStatus };
  IMPORT_OFFLINE_DICT: { status: OfflineDictionaryStatus };
  OPEN_OPTIONS: { opened: true };
  OPEN_SIDEBAR_WITH_TEXT: { ok: boolean };
}
