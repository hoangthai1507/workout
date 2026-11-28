#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { validatePlanObject } from '../.claude/skills/managing-workouts/scripts/validate_plan.mjs';
import { ensureGitHookInstalled } from './check-immutable-history.mjs';

function slugify(text, fallback = 'item') {
  const s = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || fallback;
}

async function readTextSafe(filePath) {
  try {
    return (await fs.readFile(filePath, 'utf8')).trim();
  } catch {
    return '';
  }
}

async function readJsonDirSafe(dirPath) {
  let entries = [];
  try {
    entries = await fs.readdir(dirPath);
  } catch {
    return [];
  }
  const files = entries.filter((f) => f.endsWith('.json')).sort();
  const results = [];
  for (const file of files) {
    try {
      const raw = await fs.readFile(path.join(dirPath, file), 'utf8');
      results.push(JSON.parse(raw));
    } catch {
      // Skip malformed file without crashing
    }
  }
  return results;
}

function tryGitPull(rootDir) {
  try {
    const remotes = execFileSync('git', ['remote'], { cwd: rootDir, encoding: 'utf8' }).trim();
    if (!remotes) return 'Chưa cấu hình remote Git (chạy cục bộ)';
    execFileSync('git', ['pull', '--rebase', '--autostash'], {
      cwd: rootDir,
      stdio: 'pipe',
      encoding: 'utf8',
    });
    return 'Đã tự động kéo dữ liệu mới nhất từ iPhone/GitHub ✓';
  } catch (err) {
    return `Bỏ qua git pull (${err.message.split('\n')[0]})`;
  }
}

function formatExerciseLogLine(ex) {
  const t = ex.target || {};
  const unit = t.unit && t.unit !== 'bw' ? t.unit : '';
  const targetStr = `${t.sets ?? '?'}×${t.reps ?? '?'} @ ${t.weight ?? '?'}${unit}`;

  const sets = Array.isArray(ex.sets) ? ex.sets : [];
  const doneSets = sets.filter((s) => s.done);
  const skippedCount = sets.length - doneSets.length;

  let actualStr = 'Chưa tập hiệp nào';
  if (doneSets.length > 0) {
    const setParts = doneSets.map((s) => {
      const w = s.weight ? `${s.weight}${unit}` : 'BW';
      return `${w}×${s.reps || '?'}`;
    });
    actualStr = setParts.join(', ');
    if (skippedCount > 0) {
      actualStr += ` (bỏ qua ${skippedCount} set)`;
    }
  }

  const notePart = ex.user_note?.trim() ? ` | Ghi chú bài: "${ex.user_note.trim()}"` : '';
  return `  - ${ex.name}: Mục tiêu [${targetStr}] -> Thực tế [${actualStr}]${notePart}`;
}

export async function buildCoachBriefing(rootDir = process.cwd(), { limit = 5, syncGit = false } = {}) {
  const syncMsg = syncGit ? tryGitPull(rootDir) : null;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const [profile, program, plans, logs] = await Promise.all([
    readTextSafe(path.join(rootDir, 'context/profile.md')),
    readTextSafe(path.join(rootDir, 'context/program.md')),
    readJsonDirSafe(path.join(rootDir, 'plans')),
    readJsonDirSafe(path.join(rootDir, 'logs')),
  ]);

  const loggedIds = new Set(logs.map((l) => l.plan_id));
  const pendingPlans = plans.filter((p) => !loggedIds.has(p.id));
  const sortedLogs = [...logs].sort((a, b) =>
    `${b.performed_date}:${b.plan_id}`.localeCompare(`${a.performed_date}:${a.plan_id}`)
  );
  const recentLogs = limit > 0 ? sortedLogs.slice(0, limit) : sortedLogs;

  const lines = [];
  lines.push(`# COACHING BRIEFING (Hôm nay: ${today})`);
  if (syncMsg) lines.push(`> Đồng bộ: ${syncMsg}`);
  lines.push('');

  lines.push('## 1. Hồ sơ & Thể trạng (`context/profile.md`)');
  lines.push(profile || '(Chưa có thông tin)');
  lines.push('');

  lines.push('## 2. Khung giáo án hiện tại (`context/program.md`)');
  lines.push(program || '(Chưa có thông tin)');
  lines.push('');

  lines.push(`## 3. Lịch đã giao nhưng chưa tập trên iPhone (${pendingPlans.length} buổi)`);
  if (pendingPlans.length === 0) {
    lines.push('- Không còn buổi tập tồn đọng nào (sẵn sàng lên lịch mới).');
  } else {
    for (const p of pendingPlans) {
      const exList = (p.exercises || [])
        .map((e) => `${e.name} (${e.target_sets}×${e.target_reps} @ ${e.target_weight}${e.unit === 'bw' ? '' : e.unit || 'kg'})`)
        .join('; ');
      lines.push(`- **${p.id}** [Dự kiến ${p.date}] — ${p.title}: ${exList}`);
    }
  }
  lines.push('');

  lines.push(`## 4. Kết quả thực tế từ iPhone (${recentLogs.length}/${logs.length} buổi gần nhất)`);
  if (recentLogs.length === 0) {
    lines.push('- Chưa có nhật ký buổi tập nào trong `logs/`.');
  } else {
    for (const log of recentLogs) {
      lines.push(
        `### [${log.performed_date}] ${log.title} (Mã: ${log.plan_id} • Trạng thái: ${log.status})`
      );
      if (log.session_note?.trim()) {
        lines.push(`  *Ghi chú tổng buổi:* "${log.session_note.trim()}"`);
      }
      for (const ex of log.exercises || []) {
        lines.push(formatExerciseLogLine(ex));
      }
      lines.push('');
    }
  }

  return lines.join('\n').trim() + '\n';
}

export async function normalizeAndValidatePlanFile(filePath) {
  const fileStem = path.basename(filePath, '.json');
  const siblingLogsPath = path.resolve(path.dirname(filePath), '..', 'logs', `${fileStem}.json`);
  try {
    await fs.access(siblingLogsPath);
    throw new Error(
      `IMMUTABLE: Buổi tập "${fileStem}" đã hoàn thành và đã có dữ liệu tại logs/${fileStem}.json. Dữ liệu đã tập chỉ dùng để xem phân tích — không Agent nào được phép sửa hoặc xóa! Hãy tạo file lịch mới cho ngày tiếp theo.`
    );
  } catch (err) {
    if (err.message.startsWith('IMMUTABLE:')) throw err;
  }

  const raw = await fs.readFile(filePath, 'utf8');
  const parsed = JSON.parse(raw);
  const datePrefixMatch = fileStem.match(/^(\d{4}-\d{2}-\d{2})/);

  const usedExIds = new Set();
  const normalizedExercises = Array.isArray(parsed.exercises)
    ? parsed.exercises.map((ex, idx) => {
        if (!ex || typeof ex !== 'object' || Array.isArray(ex)) return ex;
        let baseId = ex.id ? slugify(ex.id) : slugify(ex.name, `exercise-${idx + 1}`);
        let uniqueId = baseId;
        let counter = 2;
        while (usedExIds.has(uniqueId)) {
          uniqueId = `${baseId}-${counter}`;
          counter += 1;
        }
        usedExIds.add(uniqueId);

        const targetWeightStr =
          ex.target_weight !== undefined && ex.target_weight !== null
            ? String(ex.target_weight).trim()
            : '';
        const inferredUnit = /^bodyweight$/i.test(targetWeightStr) ? 'bw' : 'kg';

        return {
          id: uniqueId,
          name: typeof ex.name === 'string' ? ex.name.trim() : ex.name,
          target_sets: Number.parseInt(ex.target_sets, 10),
          target_reps:
            ex.target_reps !== undefined && ex.target_reps !== null
              ? String(ex.target_reps).trim()
              : '',
          target_weight: targetWeightStr,
          unit: ex.unit || inferredUnit,
          guide_note: String(ex.guide_note || '').trim(),
        };
      })
    : parsed.exercises;

  const normalizedPlan = {
    id: slugify(parsed.id || fileStem),
    date: String(parsed.date || (datePrefixMatch ? datePrefixMatch[1] : '')).trim(),
    title: typeof parsed.title === 'string' ? parsed.title.trim() : parsed.title,
    coach_note: String(parsed.coach_note || '').trim(),
    exercises: normalizedExercises,
  };

  const errors = validatePlanObject(normalizedPlan, filePath);
  if (errors.length > 0) {
    const err = new Error(
      `File lịch tập "${filePath}" chưa hợp lệ:\n` + errors.map((e) => `  - ${e}`).join('\n')
    );
    err.validationErrors = errors;
    throw err;
  }

  await fs.writeFile(filePath, `${JSON.stringify(normalizedPlan, null, 2)}\n`, 'utf8');
  return normalizedPlan;
}

async function runCli() {
  const [, , subcommand, ...args] = process.argv;
  const rootDir = process.cwd();
  await ensureGitHookInstalled(rootDir);

  if (!subcommand || subcommand === 'brief') {
    const allFlag = args.includes('--all');
    const limitIdx = args.indexOf('--limit');
    const limit = allFlag
      ? 0
      : limitIdx !== -1 && args[limitIdx + 1]
        ? Number.parseInt(args[limitIdx + 1], 10) || 5
        : 5;

    const report = await buildCoachBriefing(rootDir, { limit, syncGit: true });
    process.stdout.write(report);
    return;
  }

  if (subcommand === 'publish') {
    if (args.length === 0) {
      console.error('Cách dùng: node scripts/coach.mjs publish plans/YYYY-MM-DD-<ten-buoi>.json');
      process.exit(1);
    }

    const validatedIds = [];
    for (const target of args) {
      const resolved = path.resolve(rootDir, target);
      const plan = await normalizeAndValidatePlanFile(resolved);
      validatedIds.push(plan.id);
      console.log(`✓ Đã chuẩn hóa & kiểm tra hợp lệ: ${target} (${plan.exercises.length} bài tập)`);
    }

    const remotes = execFileSync('git', ['remote'], { cwd: rootDir, encoding: 'utf8' }).trim();
    if (remotes) {
      execFileSync('git', ['pull', '--rebase', '--autostash'], { cwd: rootDir, stdio: 'inherit' });
    }

    execFileSync('git', ['add', 'context', ...args], { cwd: rootDir, stdio: 'inherit' });
    const staged = execFileSync('git', ['diff', '--cached', '--name-only'], {
      cwd: rootDir,
      encoding: 'utf8',
    }).trim();

    if (staged) {
      execFileSync('git', ['commit', '-m', `plan: publish ${validatedIds.join(', ')}`], {
        cwd: rootDir,
        stdio: 'inherit',
      });
      if (remotes) {
        execFileSync('git', ['push'], { cwd: rootDir, stdio: 'inherit' });
        console.log(`\nPUBLISHED ✓ — Đã đẩy lịch tập [${validatedIds.join(', ')}] lên iPhone thành công!`);
      } else {
        console.log(`\nCOMMITTED ✓ — Đã lưu cục bộ [${validatedIds.join(', ')}].`);
      }
    } else {
      console.log('\nKhông có thay đổi mới cần đẩy lên GitHub.');
    }
    return;
  }

  console.error(
    'Lệnh không hợp lệ. Chỉ dùng 1 trong 2 lệnh:\n' +
      '  1. node scripts/coach.mjs brief\n' +
      '  2. node scripts/coach.mjs publish plans/YYYY-MM-DD-<slug>.json'
  );
  process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  runCli().catch((err) => {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  });
}
