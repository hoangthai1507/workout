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

export function reconcileDraftWithPlan(rawPlan, existingDraft, todayDateStr = '') {
  if (!existingDraft || typeof existingDraft !== 'object') {
    return createSessionDraft(rawPlan, null, todayDateStr);
  }

  const plan = normalizePlan(rawPlan);
  const existingMap = new Map(
    (existingDraft.exercises || []).map((ex) => [ex.id, ex])
  );
  const hasAnyDoneSet = (existingDraft.exercises || []).some((ex) =>
    (ex.sets || []).some((s) => s.done)
  );
  const performedDate =
    !hasAnyDoneSet && !existingDraft.synced && todayDateStr
      ? todayDateStr
      : existingDraft.performed_date || todayDateStr || plan.date;

  return {
    ...existingDraft,
    plan_id: plan.id,
    planned_date: plan.date,
    performed_date: performedDate,
    exercises: plan.exercises.map((ex) => {
      const prev = existingMap.get(ex.id);
      if (prev && Array.isArray(prev.sets) && prev.sets.length > 0) {
        return {
          id: ex.id,
          guideOpen: Boolean(prev.guideOpen),
          noteOpen: Boolean(prev.noteOpen || String(prev.user_note || '').trim()),
          user_note: String(prev.user_note || ''),
          sets: prev.sets.map((s, idx) => ({
            set: idx + 1,
            weight: String(s.weight ?? ''),
            reps: String(s.reps ?? ''),
            done: Boolean(s.done),
            weightTouched: Boolean(s.weightTouched),
          })),
        };
      }

      const defaultWeight = extractSuggestedValue(ex.target_weight);
      const defaultReps = extractSuggestedValue(ex.target_reps);
      return {
        id: ex.id,
        guideOpen: false,
        noteOpen: false,
        user_note: '',
        sets: Array.from({ length: ex.target_sets }, (_, i) => ({
          set: i + 1,
          weight: defaultWeight,
          reps: defaultReps,
          done: false,
          weightTouched: false,
        })),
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
