const KEYS = {
  CONFIG: 'workout_note:github_config',
  PLANS_CACHE: 'workout_note:plans_cache',
  DRAFT_PREFIX: 'workout_note:draft:',
};

export function createWorkoutStorage(backend = globalThis.localStorage) {
  function readJson(key) {
    try {
      const raw = backend?.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeJson(key, value) {
    backend?.setItem(key, JSON.stringify(value));
  }

  return {
    getConfig() {
      const cfg = readJson(KEYS.CONFIG);
      if (!cfg?.owner || !cfg?.repo || !cfg?.token) return null;
      return {
        owner: String(cfg.owner).trim(),
        repo: String(cfg.repo).trim(),
        branch: String(cfg.branch || 'main').trim() || 'main',
        token: String(cfg.token).trim(),
      };
    },

    saveConfig({ owner, repo, branch = 'main', token }) {
      writeJson(KEYS.CONFIG, {
        owner: String(owner).trim(),
        repo: String(repo).trim(),
        branch: String(branch || 'main').trim() || 'main',
        token: String(token).trim(),
      });
    },

    clearConfig() {
      backend?.removeItem(KEYS.CONFIG);
    },

    getDraft(planId) {
      return readJson(`${KEYS.DRAFT_PREFIX}${planId}`);
    },

    saveDraft(planId, draft, nowIso = new Date().toISOString()) {
      const record = { ...draft, saved_locally_at: nowIso };
      writeJson(`${KEYS.DRAFT_PREFIX}${planId}`, record);
      return record;
    },

    clearDraft(planId) {
      backend?.removeItem(`${KEYS.DRAFT_PREFIX}${planId}`);
    },

    saveCachedPlans(plans, loggedIds = [], cachedAt = new Date().toISOString()) {
      writeJson(KEYS.PLANS_CACHE, {
        plans,
        loggedIds: Array.from(loggedIds),
        cachedAt,
      });
    },

    getCachedPlans() {
      return readJson(KEYS.PLANS_CACHE);
    },
  };
}
