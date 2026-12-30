export const WORDLENS_CONTEXT_MENU_ID = 'wordlens-define-selection';
export const WORDLENS_CONTEXT_MENU_TITLE = 'Define selection';

export interface ContextMenuCreateProps {
  id: string;
  title: string;
  contexts: ['selection'];
}

export interface ContextMenuUpdateProps {
  title: string;
  contexts: ['selection'];
}

export interface ContextMenusAdapter {
  create(properties: ContextMenuCreateProps, callback?: () => void): string | number | void;
  update(id: string, updateProperties: ContextMenuUpdateProps): Promise<void>;
  remove(id: string): Promise<void>;
  getLastError(): string | null;
}

export interface ContextMenuSyncResult {
  action: 'updated' | 'created' | 'recreated' | 'removed' | 'noop';
}

const DUPLICATE_ID_RE = /duplicate id|already exists/i;
const NOT_FOUND_RE = /cannot find menu item|no such menu|does not exist|not found/i;

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  if (typeof err === 'string') {
    return err;
  }
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message?: unknown }).message);
  }
  return String(err);
}

/**
 * Serialized, idempotent manager for WordLens's browser context menu item.
 *
 * Why this exists:
 * - In Chrome MV3, `contextMenus.create()` is callback-based (not Promise-wrapped by
 *   `webextension-polyfill`) and surfaces duplicate-ID errors via `chrome.runtime.lastError`.
 * - Multiple lifecycle hooks (`onInstalled`, `onStartup`, `UPDATE_SETTINGS`, `storage.onChanged`)
 *   can fire concurrently during install, extension reload, or settings changes.
 * - Serializing operations through a single Promise queue and preferring `update()` before
 *   callback-checked `create()` eliminates duplicate-ID races while still surfacing real errors.
 */
export class ContextMenuManager {
  private readonly adapter: ContextMenusAdapter;
  private readonly menuId: string;
  private readonly title: string;
  private readonly onError: (message: string, err: unknown) => void;
  private queue: Promise<void> = Promise.resolve();

  constructor(options: {
    adapter: ContextMenusAdapter;
    menuId?: string;
    title?: string;
    onError?: (message: string, err: unknown) => void;
  }) {
    this.adapter = options.adapter;
    this.menuId = options.menuId ?? WORDLENS_CONTEXT_MENU_ID;
    this.title = options.title ?? WORDLENS_CONTEXT_MENU_TITLE;
    this.onError =
      options.onError ??
      ((message, err) => {
        console.error(`[WordLens ContextMenu] ${message}`, err);
      });
  }

  /**
   * Queues an idempotent reconciliation so the context menu item either exists (when enabled)
   * or is cleanly removed (when disabled), never overlapping with concurrent lifecycle calls.
   */
  public sync(shouldExist: boolean): Promise<ContextMenuSyncResult> {
    const run = this.queue.then(() => this.reconcile(shouldExist));
    // Keep the internal queue healthy even if a caller receives an unexpected failure
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async reconcile(shouldExist: boolean): Promise<ContextMenuSyncResult> {
    if (!shouldExist) {
      return this.removeIfPresent();
    }

    // 1. Prefer idempotent in-place update if the item already exists (e.g. startup/restart/re-sync)
    try {
      await this.adapter.update(this.menuId, {
        title: this.title,
        contexts: ['selection'],
      });
      return { action: 'updated' };
    } catch (updateErr) {
      const updateMsg = extractErrorMessage(updateErr);
      if (!NOT_FOUND_RE.test(updateMsg)) {
        // Unexpected update failure — fall through to remove+create only after logging
        this.onError(
          'Unexpected error updating context menu; attempting clean recreate.',
          updateErr,
        );
      }
    }

    // 2. Item does not exist yet: create with explicit callback checking runtime.lastError
    try {
      await this.createChecked();
      return { action: 'created' };
    } catch (createErr) {
      const createMsg = extractErrorMessage(createErr);
      if (DUPLICATE_ID_RE.test(createMsg)) {
        // Recover deterministically from an external reload/install race: remove stale item & recreate once
        await this.removeIfPresent();
        await this.createChecked();
        return { action: 'recreated' };
      }
      this.onError('Failed to register WordLens context menu item.', createErr);
      throw createErr;
    }
  }

  private async removeIfPresent(): Promise<ContextMenuSyncResult> {
    try {
      await this.adapter.remove(this.menuId);
      return { action: 'removed' };
    } catch (err) {
      const msg = extractErrorMessage(err);
      if (NOT_FOUND_RE.test(msg)) {
        return { action: 'noop' };
      }
      this.onError('Failed to remove WordLens context menu item.', err);
      throw err;
    }
  }

  private createChecked(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (err?: unknown) => {
        if (settled) {
          return;
        }
        settled = true;
        if (err) {
          reject(err instanceof Error ? err : new Error(extractErrorMessage(err)));
        } else {
          resolve();
        }
      };

      try {
        this.adapter.create(
          {
            id: this.menuId,
            title: this.title,
            contexts: ['selection'],
          },
          () => {
            const lastErr = this.adapter.getLastError();
            if (lastErr) {
              finish(new Error(lastErr));
            } else {
              finish();
            }
          },
        );
      } catch (syncErr) {
        finish(syncErr);
      }
    });
  }
}

interface ChromeRuntimeLike {
  runtime?: {
    lastError?: { message?: string };
  };
}

/**
 * Builds the runtime adapter wired to webextension-polyfill + Chromium/Firefox `runtime.lastError`.
 */
export function createBrowserContextMenusAdapter(
  contextMenusApi: {
    create(properties: ContextMenuCreateProps, callback?: () => void): string | number;
    update(id: string, updateProperties: ContextMenuUpdateProps): Promise<void>;
    remove(id: string): Promise<void>;
  },
  runtimeApi: { lastError?: { message?: string } },
): ContextMenusAdapter {
  return {
    create(properties, callback) {
      return contextMenusApi.create(properties, callback);
    },
    update(id, updateProperties) {
      return contextMenusApi.update(id, updateProperties);
    },
    remove(id) {
      return contextMenusApi.remove(id);
    },
    getLastError() {
      const chromeLastErr = (globalThis as unknown as { chrome?: ChromeRuntimeLike }).chrome
        ?.runtime?.lastError?.message;
      const polyfillLastErr = runtimeApi.lastError?.message;
      return chromeLastErr ?? polyfillLastErr ?? null;
    },
  };
}
