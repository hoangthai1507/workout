import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkoutStorage } from '../app/core/storage.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

test('createWorkoutStorage saves and retrieves repo config, session drafts, and offline plan cache', () => {
  const raw = createMemoryStorage();
  const storage = createWorkoutStorage(raw);

  assert.equal(storage.getConfig(), null);
  raw.setItem('workout_note:github_config', '{corrupt-json');
  assert.equal(storage.getConfig(), null);

  storage.saveConfig({
    owner: 'thai ',
    repo: ' workout ',
    branch: '',
    token: ' github_pat_test ',
  });
  assert.deepEqual(storage.getConfig(), {
    owner: 'thai',
    repo: 'workout',
    branch: 'main',
    token: 'github_pat_test',
  });

  storage.saveDraft('2026-11-29-push', { plan_id: '2026-11-29-push', session_note: 'Nháp 1' });
  const loadedDraft = storage.getDraft('2026-11-29-push');
  assert.equal(loadedDraft.session_note, 'Nháp 1');
  assert.ok(loadedDraft.saved_locally_at);

  storage.saveCachedPlans(
    [{ id: '2026-11-29-push', date: '2026-11-29' }],
    new Set(['2026-11-27-pull'])
  );
  const cached = storage.getCachedPlans();
  assert.equal(cached.plans.length, 1);
  assert.deepEqual(cached.loggedIds, ['2026-11-27-pull']);

  storage.clearDraft('2026-11-29-push');
  assert.equal(storage.getDraft('2026-11-29-push'), null);

  // Does not throw when storage quota is exceeded
  const fullStorage = createWorkoutStorage({
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
    removeItem: () => {
      throw new Error('SecurityError');
    },
  });
  assert.doesNotThrow(() => {
    fullStorage.saveDraft('2026-11-29-push', { plan_id: '2026-11-29-push' });
    fullStorage.clearConfig();
  });
});
