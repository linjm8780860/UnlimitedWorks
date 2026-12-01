import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

function compiledProgram(source: string) {
  const code = Buffer.from(source).toString('utf8');
  return {
    format: 'uw-plugin-program.v1',
    code,
    hash: `sha256:${createHash('sha256')
      .update(`uw-plugin-program.v1\n${code}`)
      .digest('hex')}`,
    sourceBytes: Buffer.byteLength(source),
    compiledBytes: Buffer.byteLength(code),
  };
}

function execute(request: Record<string, unknown>) {
  const result = spawnSync(
    process.execPath,
    ['scripts/plugin-host-executor.mjs'],
    {
      input: JSON.stringify(request),
      encoding: 'utf8',
      timeout: 5_000,
    },
  );
  expect(result.status).toBe(0);
  expect(result.error).toBeUndefined();
  return JSON.parse(result.stdout) as Record<string, unknown>;
}

test('runs a compiled plugin in an isolated host context with frozen settings', () => {
  const program = compiledProgram(`
module.exports.describe = () => ({
  tools: [{
    name: 'transform',
    description: 'Transform input',
    handler: 'run'
  }]
});
module.exports.run = async (input) => ({
  text: input.text.toUpperCase(),
  uppercase: globalThis.uw.settings.get('uppercase'),
  hasProcess: typeof globalThis.process !== 'undefined',
  hasRequire: typeof globalThis.require !== 'undefined'
});
`);
  const result = execute({
    pluginId: 'host-executor-test',
    program,
    toolName: 'transform',
    input: { text: 'native isolation' },
    capabilities: [],
    settings: { uppercase: true },
    timeoutMs: 1_000,
  });
  expect(result).toMatchObject({
    ok: true,
    result: {
      text: 'NATIVE ISOLATION',
      uppercase: true,
      hasProcess: false,
      hasRequire: false,
    },
  });
});

test('keeps network and terminal unavailable until a typed host sandbox exists', () => {
  const program = compiledProgram(`
module.exports.describe = () => ({
  tools: [{
    name: 'inspect',
    description: 'Inspect capabilities',
    handler: 'run'
  }]
});
module.exports.run = () => ({ fetchType: typeof globalThis.fetch });
`);
  expect(
    execute({
      pluginId: 'host-no-network-test',
      program,
      toolName: 'inspect',
      capabilities: [],
      settings: {},
      timeoutMs: 1_000,
    }),
  ).toMatchObject({ ok: true, result: { fetchType: 'undefined' } });
  expect(
    execute({
      pluginId: 'host-network-test',
      program,
      toolName: 'inspect',
      capabilities: ['network'],
      settings: {},
      timeoutMs: 1_000,
    }),
  ).toMatchObject({
    ok: false,
    error: 'Plugin capabilities are unsupported by the native executor',
  });
  expect(
    execute({
      pluginId: 'host-terminal-test',
      program,
      toolName: 'inspect',
      capabilities: ['terminal'],
      settings: {},
      timeoutMs: 1_000,
    }),
  ).toMatchObject({
    ok: false,
    error: 'Plugin capabilities are unsupported by the native executor',
  });
});

test('returns a bounded failure when async plugin execution exceeds its timeout', () => {
  const program = compiledProgram(`
module.exports.describe = () => ({
  tools: [{
    name: 'wait',
    description: 'Wait forever',
    handler: 'run'
  }]
});
module.exports.run = () => new Promise(() => {});
`);
  expect(
    execute({
      pluginId: 'host-timeout-test',
      program,
      toolName: 'wait',
      capabilities: [],
      settings: {},
      timeoutMs: 120,
    }),
  ).toMatchObject({
    ok: false,
    error: 'Plugin execution timed out',
  });
});
