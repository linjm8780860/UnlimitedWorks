import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

function dispatch(
  command: string,
  args: Record<string, unknown> = {},
  env: Record<string, string> = {},
) {
  const result = spawnSync(
    process.execPath,
    ['scripts/desktop-host-command-runner.mjs'],
    {
      input: JSON.stringify({ command, args }),
      encoding: 'utf8',
      timeout: 5_000,
      env: { ...process.env, ...env },
    },
  );
  expect(result.status).toBe(0);
  expect(result.error).toBeUndefined();
  return JSON.parse(result.stdout) as Record<string, unknown>;
}

test('dispatches the host plugin contract through a child process', () => {
  const program = compiledProgram(`
module.exports.describe = () => ({
  tools: [{
    name: 'echo',
    description: 'Echo input',
    handler: 'run'
  }]
});
module.exports.run = (input) => ({ echoed: input.value });
`);
  expect(
    dispatch('plugin:execute-tool', {
      pluginId: 'desktop-dispatch-test',
      program,
      toolName: 'echo',
      input: { value: 'host-contract' },
      capabilities: [],
      settings: {},
      timeoutMs: 1_000,
    }),
  ).toMatchObject({
    ok: true,
    result: { echoed: 'host-contract' },
  });
});

test('provides basic desktop commands and rejects unknown commands', () => {
  expect(dispatch('app:get-info')).toMatchObject({
    ok: true,
    result: {
      version: '0.1.0',
      platform: expect.any(String),
      arch: expect.any(String),
    },
  });
  expect(
    dispatch('notification:show', {
      title: 'Parity',
      body: 'Desktop host contract',
    }),
  ).toMatchObject({
    ok: true,
    result: { shown: true, title: 'Parity' },
  });
  expect(dispatch('unknown:command')).toMatchObject({
    ok: false,
    error: 'Unsupported desktop host command: unknown:command',
  });
});

test('owns a durable Canvas workspace and executes host-side node tools', () => {
  const directory = mkdtempSync(join(tmpdir(), 'uw-host-canvas-'));
  const store = join(directory, 'workspace.json');
  const env = { UW_HOST_CANVAS_STORE: store };
  const now = Date.now();
  const workspace = {
    activeDocumentId: 'host-canvas',
    documents: [
      {
        id: 'host-canvas',
        projectId: 'host-project',
        name: 'Host Canvas',
        nodes: [],
        edges: [],
        groups: [],
        comments: [],
        viewport: { x: 0, y: 0, zoom: 1 },
        updatedAt: now,
      },
    ],
  };
  try {
    const saved = dispatch(
      'canvas:save-workspace',
      { workspace },
      env,
    );
    expect(saved).toMatchObject({
      ok: true,
      result: {
        ok: true,
        revision: expect.any(String),
        updatedAt: expect.any(Number),
      },
    });
    const revision = (
      saved.result as { revision: string }
    ).revision;

    const created = dispatch(
      'canvas:execute-tool',
      {
        conversationId: 'host-conversation',
        projectId: 'host-project',
        call: {
          id: 'host-call',
          type: 'function',
          function: {
            name: 'create_text_node',
            arguments: JSON.stringify({
              title: 'Durable Host Node',
              content: 'Persisted without an open Canvas tab.',
              x: 640,
              y: 320,
            }),
          },
        },
      },
      env,
    );
    expect(created).toMatchObject({
      ok: true,
      result: {
        ok: true,
        result: {
          ok: true,
          nodeId: expect.stringMatching(/^host-node-/),
          title: 'Durable Host Node',
        },
        executionId: expect.stringMatching(/^canvas-/),
        durationMs: expect.any(Number),
      },
    });

    const loaded = dispatch('canvas:load-workspace', {}, env);
    expect(loaded).toMatchObject({
      ok: true,
      result: {
        exists: true,
        revision: expect.any(String),
        workspace: {
          activeDocumentId: 'host-canvas',
          documents: [
            {
              nodes: [
                {
                  type: 'text',
                  title: 'Durable Host Node',
                  content: 'Persisted without an open Canvas tab.',
                  x: 640,
                  y: 320,
                },
              ],
            },
          ],
        },
      },
    });
    expect(
      (loaded.result as { revision: string }).revision,
    ).not.toBe(revision);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
