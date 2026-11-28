#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function findImmutableViolations(changes, loggedIds = new Set()) {
  const violations = [];

  for (const item of changes) {
    const status = String(item.status || '').toUpperCase()[0];
    const filePath = String(item.path || '').replace(/\\/g, '/');

    if (/^logs\/[^/]+\.json$/.test(filePath)) {
      violations.push(
        `IMMUTABLE LOG: Không được phép sửa, xóa hay ghi đè "${filePath}" từ máy Mac. Nhật ký tập luyện chỉ đọc để phân tích.`
      );
      continue;
    }

    const planMatch = filePath.match(/^plans\/([^/]+)\.json$/);
    if (planMatch && loggedIds.has(planMatch[1]) && status !== 'A') {
      violations.push(
        `IMMUTABLE COMPLETED PLAN: Buổi tập "${planMatch[1]}" đã tập xong (đã có kết quả trong logs/). Không được sửa hoặc xóa "${filePath}" — hãy tạo file lịch mới cho buổi tiếp theo.`
      );
    }
  }

  return violations;
}

export async function collectProtectedLogIds(rootDir = process.cwd()) {
  const ids = new Set();

  try {
    const entries = await fs.readdir(path.join(rootDir, 'logs'));
    for (const f of entries) {
      if (f.endsWith('.json')) ids.add(f.replace(/\.json$/, ''));
    }
  } catch {
    // ignore if logs/ not present
  }

  try {
    const headLogs = execFileSync('git', ['ls-tree', '--name-only', 'HEAD', 'logs/'], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.endsWith('.json'));

    for (const p of headLogs) {
      ids.add(path.basename(p, '.json'));
    }
  } catch {
    // ignore if repo has no HEAD yet
  }

  return ids;
}

export async function ensureGitHookInstalled(rootDir = process.cwd()) {
  const hooksDir = path.join(rootDir, '.git/hooks');
  const hookPath = path.join(hooksDir, 'pre-commit');
  const hookContent = `#!/bin/sh
node scripts/check-immutable-history.mjs
`;
  try {
    await fs.mkdir(hooksDir, { recursive: true });
    await fs.writeFile(hookPath, hookContent, { mode: 0o755 });
    await fs.chmod(hookPath, 0o755);
  } catch {
    // Not a git repo or read-only filesystem
  }
}

async function main() {
  const rootDir = process.cwd();
  let rawDiff = '';
  try {
    rawDiff = execFileSync('git', ['diff', '--cached', '--name-status'], {
      cwd: rootDir,
      encoding: 'utf8',
    }).trim();
  } catch {
    process.exit(0);
  }

  if (!rawDiff) process.exit(0);

  const changes = [];
  for (const line of rawDiff.split('\n')) {
    const parts = line.trim().split(/\t+/);
    if (parts.length >= 2) {
      const status = parts[0];
      for (const filePath of parts.slice(1)) {
        changes.push({ status, path: filePath });
      }
    }
  }

  const loggedIds = await collectProtectedLogIds(rootDir);
  const violations = findImmutableViolations(changes, loggedIds);

  if (violations.length > 0) {
    console.error('\n⛔ CHẶN BỞI CHỐT BẢO VỆ DỮ LIỆU ĐÃ TẬP (IMMUTABLE WORKOUT DATA):');
    for (const v of violations) {
      console.error(`  - ${v}`);
    }
    console.error(
      '\nGợi ý: Để hoàn tác thay đổi trái phép trên dữ liệu lịch sử, chạy: git checkout HEAD -- logs/ plans/\n'
    );
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
