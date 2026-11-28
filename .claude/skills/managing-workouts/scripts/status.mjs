#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

async function readJsonDir(dirPath) {
  let entries = [];
  try {
    entries = await fs.readdir(dirPath);
  } catch {
    return [];
  }

  const jsonFiles = entries.filter((f) => f.endsWith('.json')).sort();
  const items = [];
  for (const file of jsonFiles) {
    try {
      const content = await fs.readFile(path.join(dirPath, file), 'utf8');
      items.push(JSON.parse(content));
    } catch (err) {
      console.warn(`Warning: Skipping unreadable JSON file ${path.join(dirPath, file)}: ${err.message}`);
    }
  }
  return items;
}

export async function summarizeWorkspaceStatus(rootDir = process.cwd()) {
  const plans = await readJsonDir(path.join(rootDir, 'plans'));
  const logs = await readJsonDir(path.join(rootDir, 'logs'));
  const loggedIds = new Set(logs.map((l) => l.plan_id));

  const unloggedPlans = plans.filter((p) => !loggedIds.has(p.id));
  const recentLogs = [...logs]
    .sort((a, b) =>
      `${b.performed_date}:${b.plan_id}`.localeCompare(`${a.performed_date}:${a.plan_id}`)
    )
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
