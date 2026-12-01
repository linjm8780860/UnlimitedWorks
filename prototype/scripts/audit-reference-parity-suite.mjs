import { spawn } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const outputDir = path.resolve(
  process.env.AUDIT_OUTPUT_DIR ?? '.audit/parity-suite',
);
const audits = [
  {
    id: 'projects',
    script: 'scripts/audit-reference-projects.mjs',
    summary: '.audit/projects/summary.json',
  },
  {
    id: 'skills',
    script: 'scripts/audit-reference-skills.mjs',
    summary: '.audit/skills/summary.json',
  },
  {
    id: 'plugins',
    script: 'scripts/audit-reference-plugins.mjs',
    summary: '.audit/plugins/summary.json',
  },
  {
    id: 'automations',
    script: 'scripts/audit-reference-automations.mjs',
    summary: '.audit/automations/summary.json',
  },
  {
    id: 'home',
    script: 'scripts/audit-reference-home.mjs',
    summary: '.audit/home/summary.json',
  },
  {
    id: 'canvas',
    script: 'scripts/audit-reference-canvas.mjs',
    summary: '.audit/canvas/summary.json',
  },
  {
    id: 'canvas-populated',
    script: 'scripts/audit-reference-canvas-populated.mjs',
    summary: '.audit/canvas-populated/summary.json',
  },
  {
    id: 'canvas-groups',
    script: 'scripts/audit-reference-canvas-groups.mjs',
    summary: '.audit/canvas-groups/summary.json',
  },
  {
    id: 'canvas-connections',
    script: 'scripts/audit-reference-canvas-connections.mjs',
    summary: '.audit/canvas-connections/summary.json',
  },
  {
    id: 'canvas-comments',
    script: 'scripts/audit-reference-comments.mjs',
    summary: '.audit/canvas-comments/summary.json',
  },
  {
    id: 'project-canvas',
    script: 'scripts/audit-reference-project-canvas.mjs',
    summary: '.audit/project-canvas/summary.json',
  },
  {
    id: 'api-settings',
    script: 'scripts/audit-reference-api-settings.mjs',
    summary: '.audit/api-settings/summary.json',
  },
];

function scoreMetrics(summary) {
  return Object.fromEntries(
    Object.entries(summary).filter(
      ([key, value]) =>
        typeof value === 'number' &&
        (key === 'score' || /score$/i.test(key)),
    ),
  );
}

function runAudit(audit) {
  return new Promise((resolve, reject) => {
    const logPath = path.join(outputDir, `${audit.id}.log`);
    const logFd = openSync(logPath, 'w');
    const child = spawn(
      process.execPath,
      [path.join(root, audit.script)],
      {
        cwd: root,
        env: {
          ...process.env,
          FORCE_COLOR: '0',
        },
        stdio: ['ignore', logFd, logFd],
      },
    );
    let settled = false;
    const finish = (callback) => {
      if (settled) return;
      settled = true;
      try {
        closeSync(logFd);
      } catch {
        // The descriptor may already be closed during forced shutdown.
      }
      callback();
    };
    child.on('error', (error) => {
      finish(() => reject(error));
    });
    child.on('exit', (code, signal) => {
      finish(() =>
        resolve({
          code,
          signal,
          logPath,
        }),
      );
    });
  });
}

await mkdir(outputDir, { recursive: true });
const startedAt = Date.now();
const results = [];

for (const [index, audit] of audits.entries()) {
  const started = Date.now();
  process.stdout.write(
    `[${index + 1}/${audits.length}] ${audit.id} ... `,
  );
  const execution = await runAudit(audit);
  if (
    execution.code !== 0 ||
    execution.signal
  ) {
    process.stdout.write('FAILED\n');
    const log = await readFile(execution.logPath, 'utf8').catch(() => '');
    const details = [
      execution.signal ? `signal=${execution.signal}` : '',
      log.slice(-32 * 1024 * 1024),
    ]
      .filter(Boolean)
      .join('\n');
    throw new Error(`${audit.id} audit failed:\n${details}`);
  }

  let summary;
  try {
    summary = JSON.parse(
      await readFile(path.resolve(root, audit.summary), 'utf8'),
    );
  } catch (error) {
    throw new Error(
      `${audit.id} audit did not produce ${audit.summary}: ${String(error)}`,
    );
  }
  const metrics = scoreMetrics(summary);
  const durationMs = Date.now() - started;
  results.push({
    id: audit.id,
    script: audit.script,
    durationMs,
    metrics,
  });
  process.stdout.write(
    `${Object.entries(metrics)
      .map(([key, value]) => `${key}=${Number(value).toFixed(6)}`)
      .join(' ')} (${(durationMs / 1000).toFixed(1)}s)\n`,
  );
  await new Promise((resolve) => setTimeout(resolve, 2_000));
}

const report = {
  passed: true,
  referenceUrl: process.env.REFERENCE_URL ?? 'http://localhost:55021',
  replicaUrl: process.env.REPLICA_URL ?? 'http://127.0.0.1:4173',
  startedAt,
  completedAt: Date.now(),
  durationMs: Date.now() - startedAt,
  audits: results,
};
await writeFile(
  path.join(outputDir, 'summary.json'),
  `${JSON.stringify(report, null, 2)}\n`,
);

console.log(
  `Parity suite passed: ${results.length} audits in ${(
    report.durationMs / 1000
  ).toFixed(1)}s`,
);
