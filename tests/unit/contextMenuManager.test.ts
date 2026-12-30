import { describe, expect, it, vi } from 'vitest';
import {
  ContextMenuManager,
  WORDLENS_CONTEXT_MENU_ID,
  type ContextMenusAdapter,
} from '../../src/background/contextMenuManager';

function createFakeContextMenusAdapter(options?: {
  initiallyExists?: boolean;
  failFirstCreateWithDuplicate?: boolean;
  createFatalError?: string;
  asyncDelayMs?: number;
}) {
  let exists = options?.initiallyExists ?? false;
  let lastError: string | null = null;
  let failedDuplicateOnce = false;
  const delay = options?.asyncDelayMs ?? 0;

  const wait = () =>
    delay > 0 ? new Promise<void>((resolve) => setTimeout(resolve, delay)) : Promise.resolve();

  const calls = {
    create: 0,
    update: 0,
    remove: 0,
  };

  const adapter: ContextMenusAdapter = {
    create(props, callback) {
      calls.create += 1;
      const run = () => {
        if (options?.createFatalError) {
          lastError = options.createFatalError;
        } else if (options?.failFirstCreateWithDuplicate && !failedDuplicateOnce) {
          failedDuplicateOnce = true;
          exists = true;
          lastError = `Cannot create item with duplicate id ${props.id}`;
        } else if (exists) {
          lastError = `Cannot create item with duplicate id ${props.id}`;
        } else {
          exists = true;
          lastError = null;
        }
        callback?.();
        lastError = null;
      };
      if (delay > 0) {
        setTimeout(run, delay);
      } else {
        queueMicrotask(run);
      }
      return props.id;
    },
    async update(id) {
      calls.update += 1;
      await wait();
      if (!exists) {
        throw new Error(`Cannot find menu item with id ${id}`);
      }
    },
    async remove(id) {
      calls.remove += 1;
      await wait();
      if (!exists) {
        throw new Error(`Cannot find menu item with id ${id}`);
      }
      exists = false;
    },
    getLastError() {
      return lastError;
    },
  };

  return {
    adapter,
    calls,
    isPresent: () => exists,
  };
}

describe('ContextMenuManager (Chrome/Firefox/Edge idempotent registration)', () => {
  it('creates the menu item cleanly on fresh installation', async () => {
    const fake = createFakeContextMenusAdapter({ initiallyExists: false });
    const manager = new ContextMenuManager({ adapter: fake.adapter, onError: vi.fn() });

    const res = await manager.sync(true);
    expect(res.action).toBe('created');
    expect(fake.isPresent()).toBe(true);
    expect(fake.calls.create).toBe(1);
  });

  it('updates in-place without calling create() on repeated init, startup, or worker restart', async () => {
    const fake = createFakeContextMenusAdapter({ initiallyExists: true });
    const manager = new ContextMenuManager({ adapter: fake.adapter, onError: vi.fn() });

    const r1 = await manager.sync(true);
    const r2 = await manager.sync(true);
    expect(r1.action).toBe('updated');
    expect(r2.action).toBe('updated');
    expect(fake.calls.create).toBe(0);
    expect(fake.isPresent()).toBe(true);
  });

  it('serializes concurrent initialization calls so duplicate-ID errors never occur', async () => {
    const fake = createFakeContextMenusAdapter({ initiallyExists: false, asyncDelayMs: 5 });
    const onError = vi.fn();
    const manager = new ContextMenuManager({ adapter: fake.adapter, onError });

    const results = await Promise.all([manager.sync(true), manager.sync(true), manager.sync(true)]);
    expect(results.map((r) => r.action)).toEqual(['created', 'updated', 'updated']);
    expect(fake.calls.create).toBe(1);
    expect(fake.isPresent()).toBe(true);
    expect(onError).not.toHaveBeenCalled();
  });

  it('recovers deterministically if Chrome reports a duplicate-ID lastError during reload race', async () => {
    const fake = createFakeContextMenusAdapter({
      initiallyExists: false,
      failFirstCreateWithDuplicate: true,
    });
    const onError = vi.fn();
    const manager = new ContextMenuManager({ adapter: fake.adapter, onError });

    const res = await manager.sync(true);
    expect(res.action).toBe('recreated');
    expect(fake.calls.remove).toBe(1);
    expect(fake.calls.create).toBe(2);
    expect(fake.isPresent()).toBe(true);
    expect(onError).not.toHaveBeenCalled();
  });

  it('removes menu item cleanly when disabled and treats already-absent removal as noop', async () => {
    const fake = createFakeContextMenusAdapter({ initiallyExists: true });
    const manager = new ContextMenuManager({ adapter: fake.adapter, onError: vi.fn() });

    const r1 = await manager.sync(false);
    expect(r1.action).toBe('removed');
    expect(fake.isPresent()).toBe(false);

    const r2 = await manager.sync(false);
    expect(r2.action).toBe('noop');
    expect(fake.isPresent()).toBe(false);

    // Re-enabling recreates cleanly
    const r3 = await manager.sync(true);
    expect(r3.action).toBe('created');
    expect(fake.isPresent()).toBe(true);
  });

  it('does NOT silently swallow unrelated real registration errors', async () => {
    const fake = createFakeContextMenusAdapter({
      initiallyExists: false,
      createFatalError: 'Invalid contextMenus configuration',
    });
    const onError = vi.fn();
    const manager = new ContextMenuManager({ adapter: fake.adapter, onError });

    await expect(manager.sync(true)).rejects.toThrow('Invalid contextMenus configuration');
    expect(onError).toHaveBeenCalledTimes(1);
    expect(WORDLENS_CONTEXT_MENU_ID).toBe('wordlens-define-selection');
  });
});
