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
      errors.push(
        `Field "id" ("${plan.id}") must match filename "${path.basename(filename)}" (expected "${expectedFilename}").`
      );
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
    console.error(
      'Usage: node .claude/skills/managing-workouts/scripts/validate_plan.mjs plans/<id>.json'
    );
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
