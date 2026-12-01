import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

type HostResponse = {
  id: string | number;
  ok: boolean;
  result?: Record<string, unknown>;
  error?: string;
};

class HostSession {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly pending = new Map<
    string | number,
    (response: HostResponse) => void
  >();
  private buffer = '';
  private sequence = 0;

  constructor(env: Record<string, string> = {}) {
    this.child = spawn(
      process.execPath,
      ['scripts/desktop-host-server.mjs'],
      {
        cwd: process.cwd(),
        env: { ...process.env, ...env },
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', (chunk: string) => {
      this.buffer += chunk;
      for (;;) {
        const newline = this.buffer.indexOf('\n');
        if (newline < 0) break;
        const line = this.buffer.slice(0, newline);
        this.buffer = this.buffer.slice(newline + 1);
        if (!line.trim()) continue;
        const response = JSON.parse(line) as HostResponse;
        this.pending.get(response.id)?.(response);
        this.pending.delete(response.id);
      }
    });
  }

  request(
    command: string,
    args: Record<string, unknown> = {},
  ): Promise<HostResponse> {
    this.sequence += 1;
    const id = `request-${this.sequence}`;
    const response = new Promise<HostResponse>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Desktop host request timed out: ${command}`));
      }, 10_000);
      this.pending.set(id, (value) => {
        clearTimeout(timeout);
        resolve(value);
      });
    });
    this.child.stdin.write(
      `${JSON.stringify({ id, command, args })}\n`,
    );
    return response;
  }

  async close() {
    if (this.child.exitCode !== null) return;
    this.child.stdin.end();
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.child.kill('SIGKILL');
        reject(new Error('Desktop host server did not exit'));
      }, 5_000);
      this.child.once('exit', () => {
        clearTimeout(timeout);
        resolve();
      });
    });
  }
}

test('runs a persistent correlated desktop host protocol', async () => {
  const host = new HostSession();
  try {
    const [info, notification] = await Promise.all([
      host.request('app:get-info'),
      host.request('notification:show', {
        title: 'Durable host',
        body: 'Correlated response',
      }),
    ]);
    expect(info).toMatchObject({
      id: 'request-1',
      ok: true,
      result: {
        version: '0.1.0',
        platform: expect.any(String),
        arch: expect.any(String),
      },
    });
    expect(notification).toMatchObject({
      id: 'request-2',
      ok: true,
      result: {
        shown: true,
        title: 'Durable host',
      },
    });

    const invalid = await host.request('unknown:command');
    expect(invalid).toMatchObject({
      ok: false,
      error: 'Unsupported desktop host command: unknown:command',
    });
  } finally {
    await host.close();
  }
});

test('retains the atomic Canvas workspace across host requests', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'uw-host-server-'));
  const store = join(directory, 'workspace.json');
  const host = new HostSession({ UW_HOST_CANVAS_STORE: store });
  try {
    const now = Date.now();
    const workspace = {
      activeDocumentId: 'server-canvas',
      documents: [
        {
          id: 'server-canvas',
          projectId: 'server-project',
          name: 'Server Canvas',
          nodes: [],
          edges: [],
          groups: [],
          comments: [],
          viewport: { x: 0, y: 0, zoom: 1 },
          updatedAt: now,
        },
      ],
    };
    const saved = await host.request('canvas:save-workspace', { workspace });
    expect(saved).toMatchObject({
      ok: true,
      result: {
        ok: true,
        revision: expect.any(String),
        updatedAt: expect.any(Number),
      },
    });

    const created = await host.request('canvas:execute-tool', {
      projectId: 'server-project',
      call: {
        type: 'function',
        function: {
          name: 'create_text_node',
          arguments: JSON.stringify({
            title: 'Persistent Host Node',
            content: 'Created by the long-lived host process.',
            x: 720,
            y: 360,
          }),
        },
      },
    });
    expect(created).toMatchObject({
      ok: true,
      result: {
        ok: true,
        result: {
          ok: true,
          nodeId: expect.stringMatching(/^host-node-/),
        },
      },
    });

    const loaded = await host.request('canvas:load-workspace');
    expect(loaded).toMatchObject({
      ok: true,
      result: {
        exists: true,
        workspace: {
          documents: [
            {
              nodes: [
                {
                  title: 'Persistent Host Node',
                  content: 'Created by the long-lived host process.',
                  x: 720,
                  y: 360,
                },
              ],
            },
          ],
        },
      },
    });
  } finally {
    await host.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('owns native project files and media probes through one host session', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'uw-host-files-'));
  const projectDirectory = join(directory, 'Project');
  const mediaDirectory = join(projectDirectory, 'Media');
  const textPath = join(projectDirectory, 'project.json');
  const imagePath = join(projectDirectory, 'cover.png');
  const host = new HostSession();
  try {
    expect(
      await host.request('filesystem:create-directory', {
        path: mediaDirectory,
      }),
    ).toMatchObject({
      ok: true,
      result: { ok: true, path: mediaDirectory },
    });

    const text = JSON.stringify({ name: 'Native Project' });
    expect(
      await host.request('filesystem:write-text-atomic', {
        path: textPath,
        content: text,
      }),
    ).toMatchObject({
      ok: true,
      result: {
        ok: true,
        path: textPath,
        size: Buffer.byteLength(text),
      },
    });
    expect(
      await host.request('filesystem:read-text', { path: textPath }),
    ).toMatchObject({
      ok: true,
      result: {
        exists: true,
        content: text,
        size: Buffer.byteLength(text),
      },
    });

    const imageBase64 = Buffer.from('host-image').toString('base64');
    expect(
      await host.request('filesystem:write-base64-atomic', {
        path: imagePath,
        mimeType: 'image/png',
        base64: imageBase64,
      }),
    ).toMatchObject({
      ok: true,
      result: {
        ok: true,
        path: imagePath,
        size: Buffer.byteLength('host-image'),
      },
    });
    expect(
      await host.request('filesystem:read-base64', { path: imagePath }),
    ).toMatchObject({
      ok: true,
      result: {
        exists: true,
        base64: imageBase64,
        mimeType: 'image/png',
      },
    });

    const listing = await host.request('filesystem:list-directory', {
      path: projectDirectory,
    });
    expect(listing.ok).toBe(true);
    expect(listing.result).toEqual([
      {
        name: 'Media',
        kind: 'directory',
        path: mediaDirectory,
        updatedAt: expect.any(Number),
      },
      {
        name: 'cover.png',
        kind: 'file',
        path: imagePath,
        size: Buffer.byteLength('host-image'),
        updatedAt: expect.any(Number),
      },
      {
        name: 'project.json',
        kind: 'file',
        path: textPath,
        size: Buffer.byteLength(text),
        updatedAt: expect.any(Number),
      },
    ]);

    expect(
      await host.request('media:probe-tools'),
    ).toMatchObject({
      ok: true,
      result: {
        ffmpeg: {
          available: expect.any(Boolean),
        },
        ffprobe: {
          available: expect.any(Boolean),
        },
        checkedAt: expect.any(Number),
      },
    });

    expect(
      await host.request('filesystem:delete-file', { path: textPath }),
    ).toMatchObject({
      ok: true,
      result: { ok: true, path: textPath },
    });
    expect(
      await host.request('filesystem:read-text', { path: textPath }),
    ).toMatchObject({
      ok: true,
      result: { exists: false },
    });
  } finally {
    await host.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
