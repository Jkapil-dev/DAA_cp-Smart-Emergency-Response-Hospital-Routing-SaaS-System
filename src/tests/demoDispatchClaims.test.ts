import { afterEach, describe, expect, it, vi } from 'vitest';
import { readDemoDispatchClaims, tryClaimDemoIncident } from '../services/demoDispatchClaims';

const storageValues = new Map<string, string>();
let lockTail = Promise.resolve();

const storage: Storage = {
  get length() {
    return storageValues.size;
  },
  clear: () => storageValues.clear(),
  getItem: (key) => storageValues.get(key) ?? null,
  key: (index) => Array.from(storageValues.keys())[index] ?? null,
  removeItem: (key) => storageValues.delete(key),
  setItem: (key, value) => storageValues.set(key, value),
};

const locks = {
  request: async <T>(_name: string, callback: () => T | Promise<T>): Promise<T> => {
    const previous = lockTail;
    let release!: () => void;
    lockTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await callback();
    } finally {
      release();
    }
  },
};

afterEach(() => {
  storageValues.clear();
  lockTail = Promise.resolve();
  vi.unstubAllGlobals();
});

describe('demo dispatch claims', () => {
  it('allows only one driver to claim an incident across concurrent tabs', async () => {
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('navigator', { locks });

    const results = await Promise.all([
      tryClaimDemoIncident('INC-DEMO-1', 'AMB-101'),
      tryClaimDemoIncident('INC-DEMO-1', 'AMB-104'),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(readDemoDispatchClaims()['INC-DEMO-1'].ambulanceId).toBe(
      results[0] ? 'AMB-101' : 'AMB-104'
    );
  });
});
