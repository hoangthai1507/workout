import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  buildCoachBriefing,
  normalizeAndValidatePlanFile,
} from '../scripts/coach.mjs';
import { findImmutableViolations } from '../scripts/check-immutable-history.mjs';

test('normalizeAndValidatePlanFile auto-fills plumbing fields (id, exercise ids, unit) so Coach Agent only writes coaching fields', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'coach-publish-'));
  const planPath = path.join(tmpDir, '2026-12-01-lower-a.json');

  // Coach Agent writes minimal coaching-only fields without manual slugs or units
  const minimalCoachPlan = {
    date: '2026-12-01',
    title: 'Lower A — Chân & Mông',
    coach_note: 'Khởi động kỹ khớp gối và hông.',
    exercises: [
      {
        name: 'Barbell Back Squat',
        target_sets: 4,
        target_reps: '6-8',
        target_weight: '60-70',
        guide_note: 'Gồng chặt core, xuống qua song song.',
      },
      {
        name: 'Hanging Leg Raise',
        target_sets: 3,
        target_reps: '10-12',
        target_weight: 'Bodyweight',
      },
    ],
  };

  await fs.writeFile(planPath, JSON.stringify(minimalCoachPlan, null, 2));
  const result = await normalizeAndValidatePlanFile(planPath);

  assert.equal(result.id, '2026-12-01-lower-a');
  assert.equal(result.exercises[0].id, 'barbell-back-squat');
  assert.equal(result.exercises[0].unit, 'kg');
  assert.equal(result.exercises[1].id, 'hanging-leg-raise');
  assert.equal(result.exercises[1].unit, 'bw');
});

test('buildCoachBriefing produces a single compact digest with profile, program, pending plans, and set-by-set logs', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'coach-brief-'));
  await fs.mkdir(path.join(tmpDir, 'context'), { recursive: true });
  await fs.mkdir(path.join(tmpDir, 'plans'), { recursive: true });
  await fs.mkdir(path.join(tmpDir, 'logs'), { recursive: true });

  await fs.writeFile(path.join(tmpDir, 'context/profile.md'), '# Profile\nMục tiêu: Tăng cơ');
  await fs.writeFile(path.join(tmpDir, 'context/program.md'), '# Program\nUpper / Lower 4 buổi');
  await fs.writeFile(
    path.join(tmpDir, 'plans/2026-11-29-upper-a.json'),
    JSON.stringify({
      id: '2026-11-29-upper-a',
      date: '2026-11-29',
      title: 'Upper A',
      exercises: [],
    })
  );
  await fs.writeFile(
    path.join(tmpDir, 'plans/2026-12-01-lower-a.json'),
    JSON.stringify({
      id: '2026-12-01-lower-a',
      date: '2026-12-01',
      title: 'Lower A',
      exercises: [{ name: 'Squat', target_sets: 4, target_reps: '6-8', target_weight: '60-70', unit: 'kg' }],
    })
  );
  await fs.writeFile(
    path.join(tmpDir, 'logs/2026-11-29-upper-a.json'),
    JSON.stringify({
      plan_id: '2026-11-29-upper-a',
      planned_date: '2026-11-29',
      performed_date: '2026-11-29',
      title: 'Upper A',
      status: 'completed',
      session_note: 'Đẩy khỏe, ngủ đủ giấc',
      exercises: [
        {
          id: 'bench',
          name: 'Incline Dumbbell Bench Press',
          completed: true,
          target: { sets: 4, reps: '8-10', weight: '20-24', unit: 'kg' },
          sets: [
            { set: 1, weight: '22', reps: '10', done: true },
            { set: 2, weight: '24', reps: '9', done: true },
          ],
          user_note: '24kg êm vai',
        },
      ],
    })
  );

  const report = await buildCoachBriefing(tmpDir, { limit: 5 });
  assert.ok(report.includes('Mục tiêu: Tăng cơ'));
  assert.ok(report.includes('Upper / Lower 4 buổi'));
  assert.ok(report.includes('2026-12-01-lower-a'));
  assert.ok(report.includes('22kg×10'));
  assert.ok(report.includes('24kg×9'));
  assert.ok(report.includes('24kg êm vai'));
  assert.ok(report.includes('Đẩy khỏe, ngủ đủ giấc'));
});

test('immutability guard blocks modifying/deleting any logs/*.json or completed plans/*.json', async () => {
  const loggedIds = new Set(['2026-11-29-upper-a']);

  // Allowed: new plan or editing an unlogged plan, plus context updates
  assert.deepEqual(
    findImmutableViolations(
      [
        { status: 'A', path: 'plans/2026-12-02-lower-a.json' },
        { status: 'M', path: 'plans/2026-12-01-unlogged.json' },
        { status: 'M', path: 'context/profile.md' },
      ],
      loggedIds
    ),
    []
  );

  // Blocked: modifying or deleting logs/*.json, or modifying/deleting an already-logged plan
  const violations = findImmutableViolations(
    [
      { status: 'D', path: 'logs/2026-11-29-upper-a.json' },
      { status: 'M', path: 'logs/2026-11-29-upper-a.json' },
      { status: 'M', path: 'plans/2026-11-29-upper-a.json' },
    ],
    loggedIds
  );
  assert.equal(violations.length, 3);

  // Also blocked inside normalizeAndValidatePlanFile when logs/<id>.json exists
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'coach-immutable-'));
  await fs.mkdir(path.join(tmpDir, 'plans'), { recursive: true });
  await fs.mkdir(path.join(tmpDir, 'logs'), { recursive: true });
  const completedPlanPath = path.join(tmpDir, 'plans/2026-11-29-upper-a.json');
  await fs.writeFile(
    completedPlanPath,
    JSON.stringify({
      title: 'Upper A',
      exercises: [{ name: 'Bench Press', target_sets: 3, target_reps: '8', target_weight: '60' }],
    })
  );
  await fs.writeFile(
    path.join(tmpDir, 'logs/2026-11-29-upper-a.json'),
    JSON.stringify({ plan_id: '2026-11-29-upper-a', status: 'completed' })
  );

  await assert.rejects(
    () => normalizeAndValidatePlanFile(completedPlanPath),
    (err) => err.message.includes('IMMUTABLE')
  );
});
