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
    date: '2026-02-31',
    title: '',
    exercises: [null, { id: 'bench', name: 'Bench Press', target_sets: 4, target_reps: '8', target_weight: '60' }],
  };
  const errors = validatePlanObject(broken, '2026-11-29-upper-a.json');
  assert.ok(errors.some((e) => e.includes('must match filename')));
  assert.ok(errors.some((e) => e.includes('valid calendar date')));
  assert.ok(errors.some((e) => e.includes('must be an object')));
  assert.ok(errors.some((e) => e.includes('"unit" is required')));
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
      exercises: [
        { name: 'Lat Pulldown', completed: true, sets: [{ weight: '50', reps: '10', done: true }] },
      ],
    })
  );

  const summary = await summarizeWorkspaceStatus(tmpDir);
  assert.equal(summary.unloggedPlans.length, 1);
  assert.equal(summary.unloggedPlans[0].id, '2026-11-29-push');
  assert.equal(summary.recentLogs.length, 1);
  assert.equal(summary.recentLogs[0].plan_id, '2026-11-27-pull');
});
