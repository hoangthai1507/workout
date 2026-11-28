import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractSuggestedValue,
  formatTargetSummary,
  createSessionDraft,
  reconcileDraftWithPlan,
  toggleGuidePanel,
  toggleNotePanel,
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
      target_sets: 2,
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
    '2 sets × 10-12 reps • Bodyweight'
  );
});

test('createSessionDraft collapses guide and empty user notes by default, cascades weights, and builds canonical log', () => {
  let draft = createSessionDraft(samplePlan, null, '2026-11-30');
  assert.equal(draft.exercises[0].guideOpen, false);
  assert.equal(draft.exercises[0].noteOpen, false);
  assert.equal(draft.exercises[0].sets.length, 4);
  assert.equal(draft.exercises[0].sets[0].weight, '20');
  assert.equal(draft.exercises[0].sets[0].reps, '8');

  draft = toggleGuidePanel(draft, 'incline-db-press');
  assert.equal(draft.exercises[0].guideOpen, true);
  draft = toggleNotePanel(draft, 'incline-db-press');
  assert.equal(draft.exercises[0].noteOpen, true);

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

  // removeLastSet never removes the last remaining set
  draft = removeLastSet(draft, 'dips');
  draft = removeLastSet(draft, 'dips');
  assert.equal(draft.exercises[1].sets.length, 1);

  draft = updateExerciseNote(draft, 'incline-db-press', 'Lên 24kg hiệp 3 rất đầm');
  draft = updateSessionNote(draft, 'Buổi tập chất lượng cao');

  const partialLog = buildWorkoutLog(samplePlan, draft, '2026-11-30T18:30:00+07:00');
  assert.equal(partialLog.status, 'partial');
  assert.equal(partialLog.performed_date, '2026-11-30');
  assert.equal(partialLog.exercises[0].completed, true);
  assert.equal(partialLog.exercises[1].completed, false);
  assert.equal(partialLog.exercises[0].user_note, 'Lên 24kg hiệp 3 rất đầm');
  assert.equal(partialLog.session_note, 'Buổi tập chất lượng cao');

  // Rehydrating from an existing log with a user_note opens that note panel automatically
  const rehydrated = createSessionDraft(samplePlan, partialLog, '2026-11-30');
  assert.equal(rehydrated.exercises[0].noteOpen, true);
  assert.equal(rehydrated.exercises[1].noteOpen, false);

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

  assert.equal(
    selectDefaultPlanId(plans, new Set(['2026-11-27-pull', '2026-11-29-push']), '2026-11-29'),
    '2026-11-29-push'
  );
  assert.equal(
    selectDefaultPlanId(plans, new Set(['2026-11-27-pull']), '2026-11-30'),
    '2026-11-29-push'
  );
  assert.equal(
    selectDefaultPlanId(
      plans,
      new Set(['2026-11-27-pull', '2026-11-29-push', '2026-12-01-legs']),
      '2026-12-02'
    ),
    '2026-12-01-legs'
  );
});

test('reconcileDraftWithPlan preserves logged exercises, adds new exercises, and updates performed_date when unstarted', () => {
  // User peeked on Nov 29 (no sets done yet)
  let peekedDraft = createSessionDraft(samplePlan, null, '2026-11-29');
  peekedDraft = toggleGuidePanel(peekedDraft, 'incline-db-press');

  // Agent adds a 3rd exercise and user opens it on Nov 30 to actually lift
  const updatedPlan = {
    ...samplePlan,
    exercises: [
      ...samplePlan.exercises,
      {
        id: 'lateral-raise',
        name: 'Lateral Raise',
        target_sets: 3,
        target_reps: '12-15',
        target_weight: '8-10',
        unit: 'kg',
        guide_note: '',
      },
    ],
  };

  const reconciled = reconcileDraftWithPlan(updatedPlan, peekedDraft, '2026-11-30');
  assert.equal(reconciled.performed_date, '2026-11-30');
  assert.equal(reconciled.exercises.length, 3);
  assert.equal(reconciled.exercises[0].guideOpen, true);
  assert.equal(reconciled.exercises[2].id, 'lateral-raise');
  assert.equal(reconciled.exercises[2].sets.length, 3);
});
