# Workout Note & Anthropic Agent Coaching Hub Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a zero-build mobile PWA gym workout note sheet synced with a Private GitHub Repository and an Anthropic-standard Agent Skill (`managing-workouts`) in `/Users/thai/workout` so any AI agent can read workout history and publish validated workout plans to the user's phone.

**Architecture:** File-system state split cleanly into Agent-written `plans/<id>.json` + `context/*.md` and Phone-written `logs/<id>.json` to eliminate Git merge conflicts. Agent coaching follows Anthropic's Progressive Disclosure pattern (`CLAUDE.md` -> `.claude/skills/managing-workouts/SKILL.md` -> `reference/schemas.md` + deterministic `scripts/validate_plan.mjs` & `scripts/status.mjs`), while `app/` provides an offline-first Vanilla ES Module PWA with instant `localStorage` draft persistence and idempotent UTF-8 GitHub Contents API sync.

**Tech Stack:** HTML5, CSS3 (Editorial Logbook tokens + `tabular-nums`), Vanilla JavaScript ES Modules (`>= ES2022`), Service Worker + Web App Manifest, GitHub REST API v3, Node.js (`>= 18`, built-in `node:test` & `node:assert/strict`, zero npm dependencies).

---

## File Map & Responsibilities

- `.gitignore`: Ignore OS artifacts, `.superpowers/`, `.env*`.
- `app/core/utf8-base64.js`: Encode/decode arbitrary UTF-8 strings (Vietnamese diacritics, symbols) to/from Base64 in both Browser and Node.
- `app/core/workout-model.js`: Pure state functions for normalizing plans, extracting weight/rep range defaults, cascading weight edits across sets, toggling UI panels, selecting default plan, and building canonical `logs/<id>.json` payloads.
- `app/core/storage.js`: `localStorage` wrapper for GitHub repo credentials, instant per-session workout drafts, and offline plan list caching.
- `app/core/github-client.js`: GitHub Contents API client (`GET` plans/logs, `GET` latest `sha` + `PUT` idempotent UTF-8 log commits, clear Vietnamese error translation).
- `.claude/skills/managing-workouts/scripts/validate_plan.mjs`: CLI validator enforcing the `plans/<id>.json` schema with actionable self-correction messages for AI agents.
- `.claude/skills/managing-workouts/scripts/status.mjs`: CLI helper running `git pull --rebase --autostash` (when remote exists) and printing unlogged plans + recent 5 workout logs.
- `.claude/skills/managing-workouts/SKILL.md` & `reference/schemas.md`: Anthropic-standard Agent Skill instructions and 1-level-deep schema reference (symlinked at `.agents/skills/managing-workouts`).
- `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `context/profile.md`, `context/program.md`, `plans/2026-11-29-upper-a.json`: Agent entrypoints, trainee long-term memory templates, and a validated sample workout plan.
- `app/index.html`, `app/styles.css`, `app/app.js`, `app/manifest.json`, `app/sw.js`, `app/icons/icon.svg`, `README.md`: Editorial Logbook mobile PWA UI, offline shell cache, and 2-minute phone setup guide.
- `tests/*.test.mjs`: Automated test suite executed via `node --test`.

---

### Task 1: Scaffolding & UTF-8 Safe Base64 Codec

**Files:**
- Create: `.gitignore`
- Create: `app/core/utf8-base64.js`
- Test: `tests/utf8-base64.test.mjs`

- [ ] **Step 1: Write `.gitignore` and the failing UTF-8 Base64 test**

Create `.gitignore`:
```gitignore
.DS_Store
.superpowers/
.env
.env.*
node_modules/
```

Create `tests/utf8-base64.test.mjs`:
```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeUtf8Base64, decodeUtf8Base64 } from '../app/core/utf8-base64.js';

test('encodeUtf8Base64 and decodeUtf8Base64 preserve Vietnamese diacritics and multiline JSON', () => {
  const original = JSON.stringify(
    {
      title: 'Push — Ngực, Vai, Tay sau',
      guide_note: 'Ép chặt bả vai, hạ tạ chậm 2 giây ở góc 45°',
      user_note: 'Hiệp cuối hơi mỏi cổ tay trái ✓',
    },
    null,
    2
  );

  const encoded = encodeUtf8Base64(original);
  assert.equal(typeof encoded, 'string');
  assert.ok(!encoded.includes('\n'), 'Encoded output should be single-line Base64');

  // Simulate GitHub Contents API wrapping Base64 with line breaks every 60 chars
  const githubWrapped = encoded.replace(/(.{60})/g, '$1\n');
  const decoded = decodeUtf8Base64(githubWrapped);
  assert.equal(decoded, original);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/utf8-base64.test.mjs`
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `../app/core/utf8-base64.js`.

- [ ] **Step 3: Write minimal implementation of `app/core/utf8-base64.js`**

Create `app/core/utf8-base64.js`:
```javascript
export function encodeUtf8Base64(text) {
  const bytes = new TextEncoder().encode(String(text));
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function decodeUtf8Base64(base64Input) {
  const normalized = String(base64Input).replace(/\s+/g, '');
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/utf8-base64.test.mjs`
Expected: PASS (`1 passing`).

- [ ] **Step 5: Commit**

```bash
git add .gitignore app/core/utf8-base64.js tests/utf8-base64.test.mjs
git commit -m "feat(core): add UTF-8 safe Base64 encoder and decoder"
```

---

### Task 2: Workout Domain Model & Session Selection Logic

**Files:**
- Create: `app/core/workout-model.js`
- Test: `tests/workout-model.test.mjs`

- [ ] **Step 1: Write failing tests for workout model behaviors**

Create `tests/workout-model.test.mjs`:
```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractSuggestedValue,
  formatTargetSummary,
  createSessionDraft,
  updateSetWeight,
  updateSetReps,
  toggleSetDone,
  addSet,
  removeLastSet,
  updateExerciseNote,
  updateSessionNote,
  buildWorkoutLog,
  selectDefaultPlanId,
} from '../app/core/workout-model.js';

const samplePlan = {
  id: '2026-11-29-push',
  date: '2026-11-29',
  title: 'Push — Ngực, Vai, Tay sau',
  coach_note: 'Khởi động kỹ khớp vai 5 phút.',
  exercises: [
    {
      id: 'incline-db-press',
      name: 'Incline Dumbbell Bench Press',
      target_sets: 4,
      target_reps: '8-10',
      target_weight: '20-24',
      unit: 'kg',
      guide_note: 'Ghế dốc 30 độ, hạ chậm 2 giây.',
    },
    {
      id: 'dips',
      name: 'Parallel Bar Dips',
      target_sets: 3,
      target_reps: '10-12',
      target_weight: 'Bodyweight',
      unit: 'bw',
      guide_note: '',
    },
  ],
};

test('extractSuggestedValue extracts lower numeric bound or empty string for bodyweight', () => {
  assert.equal(extractSuggestedValue('20-24'), '20');
  assert.equal(extractSuggestedValue('12.5 - 15'), '12.5');
  assert.equal(extractSuggestedValue('8-10'), '8');
  assert.equal(extractSuggestedValue(60), '60');
  assert.equal(extractSuggestedValue('Bodyweight'), '');
});

test('formatTargetSummary formats sets, reps, and weight range cleanly', () => {
  assert.equal(
    formatTargetSummary(samplePlan.exercises[0]),
    '4 sets × 8-10 reps • 20-24 kg'
  );
  assert.equal(
    formatTargetSummary(samplePlan.exercises[1]),
    '3 sets × 10-12 reps • Bodyweight'
  );
});

test('createSessionDraft collapses guide and empty user notes by default, cascades weight edits, and builds log', () => {
  let draft = createSessionDraft(samplePlan, null, '2026-11-30');
  assert.equal(draft.exercises[0].guideOpen, false);
  assert.equal(draft.exercises[0].noteOpen, false);
  assert.equal(draft.exercises[0].sets.length, 4);
  assert.equal(draft.exercises[0].sets[0].weight, '20');
  assert.equal(draft.exercises[0].sets[0].reps, '8');

  // Editing Set 1 weight cascades to unchecked, untouched subsequent sets
  draft = updateSetWeight(draft, 'incline-db-press', 0, '22');
  assert.deepEqual(
    draft.exercises[0].sets.map((s) => s.weight),
    ['22', '22', '22', '22']
  );

  // Touching Set 3 manually prevents Set 2 edits from overwriting Set 3
  draft = updateSetWeight(draft, 'incline-db-press', 2, '24');
  draft = updateSetWeight(draft, 'incline-db-press', 1, '22.5');
  assert.deepEqual(
    draft.exercises[0].sets.map((s) => s.weight),
    ['22', '22.5', '24', '22.5']
  );

  draft = updateSetReps(draft, 'incline-db-press', 0, '10');
  draft = toggleSetDone(draft, 'incline-db-press', 0);
  draft = addSet(draft, 'incline-db-press');
  assert.equal(draft.exercises[0].sets.length, 5);
  draft = removeLastSet(draft, 'incline-db-press');
  assert.equal(draft.exercises[0].sets.length, 4);

  draft = updateExerciseNote(draft, 'incline-db-press', 'Lên 24kg hiệp 3 rất đầm');
  assert.equal(draft.exercises[0].noteOpen, true);
  draft = updateSessionNote(draft, 'Buổi tập chất lượng cao');

  const partialLog = buildWorkoutLog(samplePlan, draft, '2026-11-30T18:30:00+07:00');
  assert.equal(partialLog.status, 'partial');
  assert.equal(partialLog.performed_date, '2026-11-30');
  assert.equal(partialLog.exercises[0].completed, true);
  assert.equal(partialLog.exercises[1].completed, false);
  assert.equal(partialLog.exercises[0].user_note, 'Lên 24kg hiệp 3 rất đầm');
  assert.equal(partialLog.session_note, 'Buổi tập chất lượng cao');

  // Complete second exercise -> status becomes completed
  draft = toggleSetDone(draft, 'dips', 0);
  const fullLog = buildWorkoutLog(samplePlan, draft, '2026-11-30T18:45:00+07:00');
  assert.equal(fullLog.status, 'completed');
});

test('selectDefaultPlanId prioritizes today, then earliest unlogged, then latest overall', () => {
  const plans = [
    { id: '2026-11-27-pull', date: '2026-11-27' },
    { id: '2026-11-29-push', date: '2026-11-29' },
    { id: '2026-12-01-legs', date: '2026-12-01' },
  ];

  // Exact match on today wins even if already logged earlier today
  assert.equal(
    selectDefaultPlanId(plans, new Set(['2026-11-27-pull', '2026-11-29-push']), '2026-11-29'),
    '2026-11-29-push'
  );

  // Off-day picks earliest unlogged plan (e.g. skipped Sunday, went Monday)
  assert.equal(
    selectDefaultPlanId(plans, new Set(['2026-11-27-pull']), '2026-11-30'),
    '2026-11-29-push'
  );

  // All logged picks most recent plan
  assert.equal(
    selectDefaultPlanId(
      plans,
      new Set(['2026-11-27-pull', '2026-11-29-push', '2026-12-01-legs']),
      '2026-12-02'
    ),
    '2026-12-01-legs'
  );
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/workout-model.test.mjs`
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `../app/core/workout-model.js`.

- [ ] **Step 3: Implement `app/core/workout-model.js`**

Create `app/core/workout-model.js`:
```javascript
export function slugifyId(text, fallbackIndex = 0) {
  const slug = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || `exercise-${fallbackIndex + 1}`;
}

export function extractSuggestedValue(rangeOrValue) {
  if (rangeOrValue === null || rangeOrValue === undefined) return '';
  const raw = String(rangeOrValue).trim();
  const match = raw.match(/^(\d+(?:\.\d+)?)/);
  return match ? match[1] : '';
}

export function formatTargetSummary(exercise) {
  const sets = Number(exercise.target_sets) || 1;
  const reps = String(exercise.target_reps ?? '').trim();
  const weight = String(exercise.target_weight ?? '').trim();
  const unit = String(exercise.unit ?? 'kg').trim();
  const showUnit =
    unit &&
    unit.toLowerCase() !== 'bw' &&
    !weight.toLowerCase().includes(unit.toLowerCase()) &&
    !/bodyweight/i.test(weight);
  const weightText = showUnit ? `${weight} ${unit}` : weight;
  return `${sets} sets × ${reps} reps • ${weightText}`;
}

export function normalizePlan(plan) {
  return {
    id: String(plan.id),
    date: String(plan.date),
    title: String(plan.title || plan.id),
    coach_note: String(plan.coach_note || ''),
    exercises: (plan.exercises || []).map((ex, idx) => ({
      id: ex.id ? String(ex.id) : slugifyId(ex.name, idx),
      name: String(ex.name || `Bài ${idx + 1}`),
      target_sets: Math.max(1, Number.parseInt(ex.target_sets, 10) || 1),
      target_reps: String(ex.target_reps ?? ''),
      target_weight: String(ex.target_weight ?? ''),
      unit: String(ex.unit || 'kg'),
      guide_note: String(ex.guide_note || ''),
    })),
  };
}

export function createSessionDraft(rawPlan, existingLog = null, todayDateStr = '') {
  const plan = normalizePlan(rawPlan);
  const logExerciseMap = new Map(
    (existingLog?.exercises || []).map((ex) => [ex.id, ex])
  );

  return {
    plan_id: plan.id,
    planned_date: plan.date,
    performed_date: existingLog?.performed_date || todayDateStr || plan.date,
    session_note: String(existingLog?.session_note || ''),
    updated_at: existingLog?.updated_at || null,
    synced: Boolean(existingLog),
    exercises: plan.exercises.map((ex) => {
      const loggedEx = logExerciseMap.get(ex.id);
      const defaultWeight = extractSuggestedValue(ex.target_weight);
      const defaultReps = extractSuggestedValue(ex.target_reps);
      const sets = loggedEx?.sets?.length
        ? loggedEx.sets.map((s, i) => ({
            set: i + 1,
            weight: String(s.weight ?? defaultWeight),
            reps: String(s.reps ?? defaultReps),
            done: Boolean(s.done),
            weightTouched: true,
          }))
        : Array.from({ length: ex.target_sets }, (_, i) => ({
            set: i + 1,
            weight: defaultWeight,
            reps: defaultReps,
            done: false,
            weightTouched: false,
          }));
      const userNote = String(loggedEx?.user_note || '');
      return {
        id: ex.id,
        guideOpen: false,
        noteOpen: Boolean(userNote.trim()),
        user_note: userNote,
        sets,
      };
    }),
  };
}

function mapExercise(draft, exerciseId, updater) {
  return {
    ...draft,
    synced: false,
    exercises: draft.exercises.map((ex) => (ex.id === exerciseId ? updater(ex) : ex)),
  };
}

export function toggleGuidePanel(draft, exerciseId) {
  return {
    ...draft,
    exercises: draft.exercises.map((ex) =>
      ex.id === exerciseId ? { ...ex, guideOpen: !ex.guideOpen } : ex
    ),
  };
}

export function toggleNotePanel(draft, exerciseId) {
  return {
    ...draft,
    exercises: draft.exercises.map((ex) =>
      ex.id === exerciseId ? { ...ex, noteOpen: !ex.noteOpen } : ex
    ),
  };
}

export function updateSetWeight(draft, exerciseId, setIndex, newWeight) {
  const value = String(newWeight);
  return mapExercise(draft, exerciseId, (ex) => ({
    ...ex,
    sets: ex.sets.map((s, idx) => {
      if (idx === setIndex) {
        return { ...s, weight: value, weightTouched: true };
      }
      if (idx > setIndex && !s.done && !s.weightTouched) {
        return { ...s, weight: value };
      }
      return s;
    }),
  }));
}

export function updateSetReps(draft, exerciseId, setIndex, newReps) {
  const value = String(newReps);
  return mapExercise(draft, exerciseId, (ex) => ({
    ...ex,
    sets: ex.sets.map((s, idx) => (idx === setIndex ? { ...s, reps: value } : s)),
  }));
}

export function toggleSetDone(draft, exerciseId, setIndex) {
  return mapExercise(draft, exerciseId, (ex) => ({
    ...ex,
    sets: ex.sets.map((s, idx) =>
      idx === setIndex ? { ...s, done: !s.done } : s
    ),
  }));
}

export function addSet(draft, exerciseId) {
  return mapExercise(draft, exerciseId, (ex) => {
    const last = ex.sets[ex.sets.length - 1] || { weight: '', reps: '' };
    return {
      ...ex,
      sets: [
        ...ex.sets,
        {
          set: ex.sets.length + 1,
          weight: last.weight,
          reps: last.reps,
          done: false,
          weightTouched: false,
        },
      ],
    };
  });
}

export function removeLastSet(draft, exerciseId) {
  return mapExercise(draft, exerciseId, (ex) => {
    if (ex.sets.length <= 1) return ex;
    return {
      ...ex,
      sets: ex.sets.slice(0, -1),
    };
  });
}

export function updateExerciseNote(draft, exerciseId, note) {
  const text = String(note);
  return mapExercise(draft, exerciseId, (ex) => ({
    ...ex,
    user_note: text,
    noteOpen: ex.noteOpen || Boolean(text.trim()),
  }));
}

export function updateSessionNote(draft, note) {
  return {
    ...draft,
    synced: false,
    session_note: String(note),
  };
}

export function buildWorkoutLog(rawPlan, draft, nowIso = new Date().toISOString()) {
  const plan = normalizePlan(rawPlan);
  const draftMap = new Map(draft.exercises.map((ex) => [ex.id, ex]));

  const exercises = plan.exercises.map((planEx) => {
    const draftEx = draftMap.get(planEx.id);
    const sets = (draftEx?.sets || []).map((s, idx) => ({
      set: idx + 1,
      weight: String(s.weight ?? '').trim(),
      reps: String(s.reps ?? '').trim(),
      done: Boolean(s.done),
    }));
    const completed = sets.some((s) => s.done);
    return {
      id: planEx.id,
      name: planEx.name,
      completed,
      target: {
        sets: planEx.target_sets,
        reps: planEx.target_reps,
        weight: planEx.target_weight,
        unit: planEx.unit,
      },
      sets,
      user_note: String(draftEx?.user_note || '').trim(),
    };
  });

  const allExercisesCompleted =
    exercises.length > 0 && exercises.every((ex) => ex.completed);

  return {
    plan_id: plan.id,
    planned_date: plan.date,
    performed_date: draft.performed_date || nowIso.slice(0, 10),
    updated_at: nowIso,
    title: plan.title,
    status: allExercisesCompleted ? 'completed' : 'partial',
    session_note: String(draft.session_note || '').trim(),
    exercises,
  };
}

export function selectDefaultPlanId(plans, loggedIds = new Set(), todayDateStr = '') {
  if (!Array.isArray(plans) || plans.length === 0) return null;
  const sorted = [...plans].sort((a, b) =>
    `${a.date}:${a.id}`.localeCompare(`${b.date}:${b.id}`)
  );

  const todayMatch = sorted.find((p) => p.date === todayDateStr);
  if (todayMatch) return todayMatch.id;

  const earliestUnlogged = sorted.find((p) => !loggedIds.has(p.id));
  if (earliestUnlogged) return earliestUnlogged.id;

  return sorted[sorted.length - 1].id;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/*.test.mjs`
Expected: PASS (`5 passing`).

- [ ] **Step 5: Commit**

```bash
git add app/core/workout-model.js tests/workout-model.test.mjs
git commit -m "feat(core): implement workout session model, weight cascade, and plan selector"
```

---

### Task 3: Offline Draft & Cache Storage Layer

**Files:**
- Create: `app/core/storage.js`
- Test: `tests/storage.test.mjs`

- [ ] **Step 1: Write failing tests for `app/core/storage.js`**

Create `tests/storage.test.mjs`:
```javascript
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
  const storage = createWorkoutStorage(createMemoryStorage());

  assert.equal(storage.getConfig(), null);
  storage.saveConfig({
    owner: 'thai',
    repo: 'workout',
    branch: 'main',
    token: 'github_pat_test',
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

  storage.saveCachedPlans([{ id: '2026-11-29-push', date: '2026-11-29' }], ['2026-11-27-pull']);
  const cached = storage.getCachedPlans();
  assert.equal(cached.plans.length, 1);
  assert.deepEqual(cached.loggedIds, ['2026-11-27-pull']);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/storage.test.mjs`
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `../app/core/storage.js`.

- [ ] **Step 3: Implement `app/core/storage.js`**

Create `app/core/storage.js`:
```javascript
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/*.test.mjs`
Expected: PASS (`6 passing`).

- [ ] **Step 5: Commit**

```bash
git add app/core/storage.js tests/storage.test.mjs
git commit -m "feat(core): add offline draft and plan cache localStorage adapter"
```

---

### Task 4: Idempotent GitHub Contents API Client

**Files:**
- Create: `app/core/github-client.js`
- Test: `tests/github-client.test.mjs`

- [ ] **Step 1: Write failing tests for `app/core/github-client.js`**

Create `tests/github-client.test.mjs`:
```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGitHubClient } from '../app/core/github-client.js';
import { encodeUtf8Base64, decodeUtf8Base64 } from '../app/core/utf8-base64.js';

test('fetchPlansAndLogsIndex loads UTF-8 plans and handles missing logs folder cleanly', async () => {
  const samplePlan = {
    id: '2026-11-29-push',
    date: '2026-11-29',
    title: 'Push — Ngực & Vai',
    exercises: [],
  };

  const mockFetch = async (url) => {
    if (url.includes('/contents/plans?')) {
      return new Response(
        JSON.stringify([{ name: '2026-11-29-push.json', path: 'plans/2026-11-29-push.json' }]),
        { status: 200 }
      );
    }
    if (url.includes('/contents/logs?')) {
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    }
    if (url.includes('/contents/plans/2026-11-29-push.json?')) {
      return new Response(
        JSON.stringify({ content: encodeUtf8Base64(JSON.stringify(samplePlan)) }),
        { status: 200 }
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const client = createGitHubClient({
    owner: 'thai',
    repo: 'workout',
    branch: 'main',
    token: 'pat_123',
    fetchImpl: mockFetch,
  });

  const result = await client.fetchPlansAndLogsIndex();
  assert.equal(result.plans.length, 1);
  assert.equal(result.plans[0].title, 'Push — Ngực & Vai');
  assert.equal(result.loggedIds.size, 0);
});

test('saveLog performs idempotent PUT by attaching latest sha when log already exists', async () => {
  const putPayloads = [];
  let existingSha = null;

  const mockFetch = async (url, options = {}) => {
    const method = options.method || 'GET';
    if (method === 'GET' && url.includes('/contents/logs/2026-11-29-push.json')) {
      if (!existingSha) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      }
      return new Response(JSON.stringify({ sha: existingSha }), { status: 200 });
    }
    if (method === 'PUT' && url.includes('/contents/logs/2026-11-29-push.json')) {
      const body = JSON.parse(options.body);
      putPayloads.push(body);
      existingSha = 'sha_after_first_save';
      return new Response(JSON.stringify({ content: { sha: existingSha } }), { status: 200 });
    }
    throw new Error(`Unexpected request: ${method} ${url}`);
  };

  const client = createGitHubClient({
    owner: 'thai',
    repo: 'workout',
    branch: 'main',
    token: 'pat_123',
    fetchImpl: mockFetch,
  });

  await client.saveLog('2026-11-29-push', { status: 'partial', session_note: 'Lần 1' });
  await client.saveLog('2026-11-29-push', { status: 'completed', session_note: 'Lần 2 tiếng Việt' });

  assert.equal(putPayloads.length, 2);
  assert.equal(putPayloads[0].sha, undefined);
  assert.equal(putPayloads[1].sha, 'sha_after_first_save');
  const secondSaved = JSON.parse(decodeUtf8Base64(putPayloads[1].content));
  assert.equal(secondSaved.session_note, 'Lần 2 tiếng Việt');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/github-client.test.mjs`
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `../app/core/github-client.js`.

- [ ] **Step 3: Implement `app/core/github-client.js`**

Create `app/core/github-client.js`:
```javascript
import { encodeUtf8Base64, decodeUtf8Base64 } from './utf8-base64.js';

export class GitHubSyncError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'GitHubSyncError';
    this.status = status;
  }
}

export function createGitHubClient({
  owner,
  repo,
  branch = 'main',
  token,
  fetchImpl = globalThis.fetch,
}) {
  const baseUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  async function request(path, options = {}) {
    let response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        cache: 'no-store',
        ...options,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(options.headers || {}),
        },
      });
    } catch {
      throw new GitHubSyncError(
        'Không có kết nối mạng. Bản nháp đã lưu an toàn trên điện thoại, hãy bấm Lưu lại khi có sóng.',
        0
      );
    }

    if (response.status === 401) {
      throw new GitHubSyncError('Mã GitHub Token không hợp lệ hoặc đã hết hạn.', 401);
    }
    if (response.status === 403) {
      throw new GitHubSyncError(
        'Token chưa được cấp quyền "Contents: Read and write" cho kho dữ liệu này.',
        403
      );
    }
    return response;
  }

  async function getFileRecord(repoPath) {
    const res = await request(
      `/contents/${repoPath}?ref=${encodeURIComponent(branch)}`
    );
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new GitHubSyncError(`Lỗi đọc file ${repoPath} (HTTP ${res.status}).`, res.status);
    }
    return res.json();
  }

  return {
    async verifyAccess() {
      const res = await request('');
      if (res.status === 404) {
        throw new GitHubSyncError(
          `Không tìm thấy kho "${owner}/${repo}" hoặc Token chưa có quyền truy cập.`,
          404
        );
      }
      if (!res.ok) {
        throw new GitHubSyncError(`Không thể kết nối GitHub (HTTP ${res.status}).`, res.status);
      }
      return res.json();
    },

    async fetchPlansAndLogsIndex() {
      const [plansRes, logsRes] = await Promise.all([
        request(`/contents/plans?ref=${encodeURIComponent(branch)}`),
        request(`/contents/logs?ref=${encodeURIComponent(branch)}`),
      ]);

      const planEntries =
        plansRes.status === 404
          ? []
          : plansRes.ok
            ? await plansRes.json()
            : (() => {
                throw new GitHubSyncError(`Không đọc được thư mục plans/ (HTTP ${plansRes.status}).`, plansRes.status);
              })();

      const logEntries =
        logsRes.status === 404
          ? []
          : logsRes.ok
            ? await logsRes.json()
            : [];

      const jsonPlanFiles = (Array.isArray(planEntries) ? planEntries : []).filter((item) =>
        item.name?.endsWith('.json')
      );

      const plans = await Promise.all(
        jsonPlanFiles.map(async (item) => {
          const record = await getFileRecord(item.path);
          return JSON.parse(decodeUtf8Base64(record.content));
        })
      );

      const loggedIds = new Set(
        (Array.isArray(logEntries) ? logEntries : [])
          .filter((item) => item.name?.endsWith('.json'))
          .map((item) => item.name.replace(/\.json$/, ''))
      );

      plans.sort((a, b) => `${a.date}:${a.id}`.localeCompare(`${b.date}:${b.id}`));
      return { plans, loggedIds };
    },

    async fetchLog(planId) {
      const record = await getFileRecord(`logs/${planId}.json`);
      if (!record) return null;
      return JSON.parse(decodeUtf8Base64(record.content));
    },

    async saveLog(planId, logObject) {
      const repoPath = `logs/${planId}.json`;
      const existing = await getFileRecord(repoPath);
      const body = {
        message: `log: record workout ${planId}`,
        content: encodeUtf8Base64(`${JSON.stringify(logObject, null, 2)}\n`),
        branch,
      };
      if (existing?.sha) {
        body.sha = existing.sha;
      }

      const res = await request(`/contents/${repoPath}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        throw new GitHubSyncError(
          `Không thể lưu kết quả lên GitHub (HTTP ${res.status}). Dữ liệu vẫn an toàn trên máy.`,
          res.status
        );
      }
      return res.json();
    },
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/*.test.mjs`
Expected: PASS (`8 passing`).

- [ ] **Step 5: Commit**

```bash
git add app/core/github-client.js tests/github-client.test.mjs
git commit -m "feat(core): implement idempotent GitHub Contents API sync client"
```

---

### Task 5: Anthropic Agent Context, Skill & Deterministic Validator Scripts

**Files:**
- Create: `.claude/skills/managing-workouts/scripts/validate_plan.mjs`
- Create: `.claude/skills/managing-workouts/scripts/status.mjs`
- Create: `.claude/skills/managing-workouts/SKILL.md`
- Create: `.claude/skills/managing-workouts/reference/schemas.md`
- Create: `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`
- Create: `context/profile.md`, `context/program.md`
- Create: `plans/2026-11-29-upper-a.json`, `logs/.gitkeep`
- Test: `tests/agent-scripts.test.mjs`

- [ ] **Step 1: Write failing tests for `validate_plan.mjs` and `status.mjs`**

Create `tests/agent-scripts.test.mjs`:
```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { validatePlanObject } from '../.claude/skills/managing-workouts/scripts/validate_plan.mjs';
import { summarizeWorkspaceStatus } from '../.claude/skills/managing-workouts/scripts/status.mjs';

test('validatePlanObject passes valid plan and returns actionable errors on invalid plan', () => {
  const valid = {
    id: '2026-11-29-upper-a',
    date: '2026-11-29',
    title: 'Upper A — Ngực, Lưng, Vai',
    coach_note: 'Khởi động kỹ khớp vai.',
    exercises: [
      {
        id: 'incline-dumbbell-bench-press',
        name: 'Incline Dumbbell Bench Press',
        target_sets: 4,
        target_reps: '8-10',
        target_weight: '20-24',
        unit: 'kg',
        guide_note: 'Ghế dốc 30 độ, hạ chậm 2 giây.',
      },
    ],
  };

  assert.deepEqual(validatePlanObject(valid, '2026-11-29-upper-a.json'), []);

  const broken = {
    id: 'wrong-id',
    date: '29-11-2026',
    title: '',
    exercises: [{ name: 'Bench Press', target_sets: 0 }],
  };
  const errors = validatePlanObject(broken, '2026-11-29-upper-a.json');
  assert.ok(errors.some((e) => e.includes('must match filename')));
  assert.ok(errors.some((e) => e.includes('YYYY-MM-DD')));
  assert.ok(errors.some((e) => e.includes('target_weight')));
});

test('summarizeWorkspaceStatus lists unlogged plans and recent completed logs', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'workout-status-'));
  await fs.mkdir(path.join(tmpDir, 'plans'), { recursive: true });
  await fs.mkdir(path.join(tmpDir, 'logs'), { recursive: true });

  await fs.writeFile(
    path.join(tmpDir, 'plans/2026-11-27-pull.json'),
    JSON.stringify({ id: '2026-11-27-pull', date: '2026-11-27', title: 'Pull A', exercises: [] })
  );
  await fs.writeFile(
    path.join(tmpDir, 'plans/2026-11-29-push.json'),
    JSON.stringify({ id: '2026-11-29-push', date: '2026-11-29', title: 'Push A', exercises: [] })
  );
  await fs.writeFile(
    path.join(tmpDir, 'logs/2026-11-27-pull.json'),
    JSON.stringify({
      plan_id: '2026-11-27-pull',
      performed_date: '2026-11-27',
      title: 'Pull A',
      status: 'completed',
      session_note: 'Kéo xô tốt',
      exercises: [{ name: 'Lat Pulldown', completed: true, sets: [{ weight: '50', reps: '10', done: true }] }],
    })
  );

  const summary = await summarizeWorkspaceStatus(tmpDir);
  assert.equal(summary.unloggedPlans.length, 1);
  assert.equal(summary.unloggedPlans[0].id, '2026-11-29-push');
  assert.equal(summary.recentLogs.length, 1);
  assert.equal(summary.recentLogs[0].plan_id, '2026-11-27-pull');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/agent-scripts.test.mjs`
Expected: FAIL with `ERR_MODULE_NOT_FOUND`.

- [ ] **Step 3: Implement validator & status scripts, Anthropic Skill files, `CLAUDE.md`/`AGENTS.md`, `context/`, and sample plan**

Create `.claude/skills/managing-workouts/scripts/validate_plan.mjs`:
```javascript
#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ALLOWED_UNITS = new Set(['kg', 'lbs', 'bw']);

export function validatePlanObject(plan, filename = '') {
  const errors = [];
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) {
    return ['Root JSON value must be an object.'];
  }

  if (typeof plan.id !== 'string' || !/^[a-z0-9-]+$/.test(plan.id)) {
    errors.push('Field "id" is required and must use lowercase kebab-case (e.g. "2026-11-29-push").');
  }

  if (filename) {
    const expectedFilename = `${plan.id}.json`;
    if (path.basename(filename) !== expectedFilename) {
      errors.push(`Field "id" ("${plan.id}") must match filename "${path.basename(filename)}" (expected "${expectedFilename}").`);
    }
  }

  if (typeof plan.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(plan.date)) {
    errors.push('Field "date" is required and must follow YYYY-MM-DD format.');
  }

  if (typeof plan.title !== 'string' || !plan.title.trim()) {
    errors.push('Field "title" is required and must be a non-empty string.');
  }

  if (!Array.isArray(plan.exercises) || plan.exercises.length === 0) {
    errors.push('Field "exercises" must be a non-empty array.');
    return errors;
  }

  const seenIds = new Set();
  plan.exercises.forEach((ex, index) => {
    const label = `exercises[${index}]${ex?.name ? ` ("${ex.name}")` : ''}`;
    if (!ex.id || typeof ex.id !== 'string' || !/^[a-z0-9-]+$/.test(ex.id)) {
      errors.push(`${label}: missing valid kebab-case "id" (e.g. "incline-dumbbell-bench-press").`);
    } else if (seenIds.has(ex.id)) {
      errors.push(`${label}: duplicate exercise id "${ex.id}".`);
    } else {
      seenIds.add(ex.id);
    }

    if (typeof ex.name !== 'string' || !ex.name.trim()) {
      errors.push(`${label}: missing non-empty "name" (standard exercise name for YouTube copy).`);
    }

    if (!Number.isInteger(ex.target_sets) || ex.target_sets < 1 || ex.target_sets > 20) {
      errors.push(`${label}: "target_sets" must be an integer between 1 and 20.`);
    }

    if (
      (typeof ex.target_reps !== 'string' && typeof ex.target_reps !== 'number') ||
      !String(ex.target_reps).trim()
    ) {
      errors.push(`${label}: "target_reps" is required (e.g. "8-10" or "12").`);
    }

    if (
      (typeof ex.target_weight !== 'string' && typeof ex.target_weight !== 'number') ||
      !String(ex.target_weight).trim()
    ) {
      errors.push(`${label}: "target_weight" is required (e.g. "20-24", "60", or "Bodyweight").`);
    }

    const unit = ex.unit ?? 'kg';
    if (!ALLOWED_UNITS.has(unit)) {
      errors.push(`${label}: "unit" must be one of "kg", "lbs", or "bw" (got "${unit}").`);
    }
  });

  return errors;
}

async function main() {
  const targetPath = process.argv[2];
  if (!targetPath) {
    console.error('Usage: node .claude/skills/managing-workouts/scripts/validate_plan.mjs plans/<id>.json');
    process.exit(1);
  }

  let raw;
  try {
    raw = await fs.readFile(targetPath, 'utf8');
  } catch (err) {
    console.error(`ERROR: Cannot read file "${targetPath}": ${err.message}`);
    process.exit(1);
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    console.error(`ERROR: Invalid JSON syntax in "${targetPath}": ${err.message}`);
    process.exit(1);
  }

  const errors = validatePlanObject(parsed, targetPath);
  if (errors.length > 0) {
    console.error(`VALIDATION FAILED for ${targetPath}:`);
    for (const e of errors) {
      console.error(`  - ${e}`);
    }
    process.exit(1);
  }

  console.log(`OK: ${targetPath} (${parsed.exercises.length} exercises validated)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
```

Create `.claude/skills/managing-workouts/scripts/status.mjs`:
```javascript
#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

async function readJsonDir(dirPath) {
  try {
    const entries = await fs.readdir(dirPath);
    const jsonFiles = entries.filter((f) => f.endsWith('.json')).sort();
    const items = [];
    for (const file of jsonFiles) {
      const content = await fs.readFile(path.join(dirPath, file), 'utf8');
      items.push(JSON.parse(content));
    }
    return items;
  } catch {
    return [];
  }
}

export async function summarizeWorkspaceStatus(rootDir = process.cwd()) {
  const plans = await readJsonDir(path.join(rootDir, 'plans'));
  const logs = await readJsonDir(path.join(rootDir, 'logs'));
  const loggedIds = new Set(logs.map((l) => l.plan_id));

  const unloggedPlans = plans.filter((p) => !loggedIds.has(p.id));
  const recentLogs = [...logs]
    .sort((a, b) => `${b.performed_date}:${b.plan_id}`.localeCompare(`${a.performed_date}:${a.plan_id}`))
    .slice(0, 5);

  return { unloggedPlans, recentLogs, totalPlans: plans.length, totalLogs: logs.length };
}

async function main() {
  try {
    const remotes = execSync('git remote', { encoding: 'utf8' }).trim();
    if (remotes) {
      execSync('git pull --rebase --autostash', { stdio: 'inherit' });
    }
  } catch {
    console.warn('Note: git pull skipped (offline or remote branch not yet pushed).');
  }

  const status = await summarizeWorkspaceStatus(process.cwd());
  console.log('=== WORKOUT WORKSPACE STATUS ===');
  console.log(`Total plans: ${status.totalPlans} | Completed logs: ${status.totalLogs}`);
  console.log('\nUnlogged Plans (pending on phone):');
  if (status.unloggedPlans.length === 0) {
    console.log('  (none)');
  } else {
    for (const p of status.unloggedPlans) {
      console.log(`  - ${p.id} [${p.date}]: ${p.title}`);
    }
  }

  console.log('\nRecent Completed Logs (newest first):');
  if (status.recentLogs.length === 0) {
    console.log('  (no workout logs recorded yet)');
  } else {
    for (const l of status.recentLogs) {
      console.log(`  - ${l.plan_id} (performed ${l.performed_date}, ${l.status}): ${l.title}`);
      if (l.session_note) console.log(`    Session note: "${l.session_note}"`);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
```

Create `.claude/skills/managing-workouts/SKILL.md`, `.claude/skills/managing-workouts/reference/schemas.md`, symlink `.agents/skills/managing-workouts`, `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `context/profile.md`, `context/program.md`, `logs/.gitkeep`, and `plans/2026-11-29-upper-a.json` following the spec in `docs/superpowers/specs/2026-11-28-workout-note-design.md`.

- [ ] **Step 4: Run tests and validate the sample plan**

Run:
```bash
node --test tests/*.test.mjs && node .claude/skills/managing-workouts/scripts/validate_plan.mjs plans/2026-11-29-upper-a.json
```
Expected: All tests PASS and validator prints `OK: plans/2026-11-29-upper-a.json`.

- [ ] **Step 5: Commit**

```bash
git add CLAUDE.md AGENTS.md GEMINI.md .claude .agents context plans logs tests/agent-scripts.test.mjs
git commit -m "feat(agent): add Anthropic managing-workouts skill, validator scripts, and context templates"
```

---

### Task 6: Editorial Logbook Mobile PWA (`app/`) & Setup Guide (`README.md`)

**Files:**
- Create: `app/index.html`
- Create: `app/styles.css`
- Create: `app/app.js`
- Create: `app/manifest.json`
- Create: `app/sw.js`
- Create: `app/icons/icon.svg`
- Create: `README.md`

- [ ] **Step 1: Implement `app/index.html`, `app/styles.css`, `app/manifest.json`, `app/icons/icon.svg`, and `app/sw.js`**

Build the Editorial Logbook mobile interface matching every requirement:
- Warm paper palette (`#FAF9F5` canvas, `#FFFFFF` card, `#141413` ink, `#C96442` terracotta accent, `#2D6A4F` done set state) + automatic dark mode (`prefers-color-scheme: dark`).
- `tabular-nums` alignment on all numeric columns and `44px` minimum touch targets.
- Header with session `<select>`, `↻` refresh button, and `⚙` GitHub connection dialog.
- Exercise Card layout:
  1. Exercise title + `📋 Copy` button right next to title (copies `exercise.name` to clipboard for YouTube search, flashes `✓ Đã chép`).
  2. Target range subtitle (`4 sets × 8-10 reps • 20-24 kg`).
  3. Action pills row: `📖 Hướng dẫn` (hidden when `guide_note` is empty; collapsed by default, toggles guide box on tap) and `✏️ Ghi chú` (collapsed by default unless user taps or `user_note` has text).
  4. Set rows (`Set`, `Mức tạ`, `Số rep`, `✓` button) with `inputmode="decimal"` / `"numeric"`, auto-select on focus, smart weight cascade, and `+ Thêm set` / `− Bớt set`.
  5. Collapsible per-exercise `user_note` `<textarea>` underneath the exercise sets.
- End-of-session `Ghi chú tổng kết buổi tập` (`session_note`) box + live local draft timestamp + primary `Lưu buổi tập` button.
- Local sample preview fallback (`../plans/2026-11-29-upper-a.json`) when opened locally before GitHub Token is configured so local testing works out of the box.

- [ ] **Step 2: Implement `app/app.js` wiring `workout-model.js`, `storage.js`, and `github-client.js`**

Wire event delegation so typing inside inputs updates `localStorage` draft state without re-rendering/losing cursor focus, while structural actions (switching session, toggling guide/note panels, adding/removing sets, toggling set completion, saving to GitHub) update targeted DOM cleanly.

- [ ] **Step 3: Write `README.md` with concise 2-minute setup instructions (GitHub Private Repo + Vercel/GitHub Pages `app/` root + Fine-Grained PAT + Add to Home Screen)**

- [ ] **Step 4: Run full automated test suite**

Run: `node --test tests/*.test.mjs`
Expected: PASS (all unit & validator tests green).

- [ ] **Step 5: Commit**

```bash
git add app README.md
git commit -m "feat(app): build Editorial Logbook mobile PWA and setup documentation"
```

---

### Task 7: End-to-End Mobile Browser Verification

**Files:**
- Verify: `app/index.html`, `app/app.js`, `.claude/skills/managing-workouts/scripts/status.mjs`

- [ ] **Step 1: Start local static server and verify mobile viewport (`390×844`)**

Run local HTTP server and verify via browser automation (`agent-browser` or headless check):
1. Exercise card renders `Incline Dumbbell Bench Press`, `4 sets × 8-10 reps • 20-24 kg`, and `Copy` button beside the title.
2. Both `guide_note` panel and `user_note` textarea are hidden on initial load.
3. Clicking `📖 Hướng dẫn` reveals `guide_note`; clicking `✏️ Ghi chú` reveals `user_note` textarea beneath the exercise.
4. Editing Set 1 weight from `20` to `22` cascades to Sets 2–4; ticking Set 1 marks it done; reloading the page restores all edits and notes from `localStorage`.

- [ ] **Step 2: Run final test suite & workspace status check**

Run:
```bash
node --test tests/*.test.mjs && node .claude/skills/managing-workouts/scripts/status.mjs
```
Expected: Zero failures, clean git tree.
