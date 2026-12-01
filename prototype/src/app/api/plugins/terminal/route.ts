import { spawn } from 'node:child_process';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { findPluginExecutable } from '@/lib/plugin-executable.server';

const PROGRAMS = new Set([
  'pwd',
  'ls',
  'rg',
  'wc',
  'uname',
  'ffprobe',
  'git',
]);
const GIT_COMMANDS = new Set([
  'status',
  'log',
  'diff',
  'show',
  'rev-parse',
  'branch',
]);

function validateArgs(program: string, value: unknown) {
  if (value === undefined) return [];
  if (
    !Array.isArray(value) ||
    value.length > 50 ||
    value.some(
      (arg) => typeof arg !== 'string' || arg.length > 2_000 || arg.includes('\0'),
    )
  ) {
    throw new Error('args must be an array of at most 50 short strings');
  }
  const args = value as string[];
  if (program === 'git') {
    if (args.length === 0) return ['status', '--short'];
    if (!GIT_COMMANDS.has(args[0])) {
      throw new Error(`git subcommand is not allowed: ${args[0]}`);
    }
    if (
      args.some(
        (arg) =>
          arg === '-c' ||
          arg.startsWith('--exec') ||
          arg.startsWith('--output') ||
          arg === '--ext-diff' ||
          arg === '--textconv',
      )
    ) {
      throw new Error('The requested git option is not allowed');
    }
  }
  if (program === 'ls' || program === 'wc' || program === 'ffprobe') {
    for (const arg of args) {
      if (arg.startsWith('-')) continue;
      if (path.isAbsolute(arg) || arg.split('/').includes('..')) {
        throw new Error(`Path argument escapes the workspace: ${arg}`);
      }
    }
  }
  return args;
}

function runCommand(input: {
  executable: string;
  program: string;
  args: string[];
  timeoutMs: number;
  maxOutputBytes: number;
}) {
  return new Promise<{
    stdout: string;
    stderr: string;
    exitCode: number | null;
    truncated: boolean;
  }>((resolve, reject) => {
    const child = spawn(input.executable, input.args, {
      cwd: process.cwd(),
      env: process.env,
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    let outputBytes = 0;
    let truncated = false;
    const append = (current: string, chunk: Buffer) => {
      if (outputBytes >= input.maxOutputBytes) {
        truncated = true;
        return current;
      }
      const remaining = input.maxOutputBytes - outputBytes;
      const selected = chunk.subarray(0, remaining);
      outputBytes += selected.length;
      if (selected.length < chunk.length) truncated = true;
      return `${current}${selected.toString('utf8')}`;
    };
    child.stdout.on('data', (chunk: Buffer) => {
      stdout = append(stdout, chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr = append(stderr, chunk);
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`Command timed out after ${input.timeoutMs} ms`));
    }, input.timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({
        stdout,
        stderr,
        exitCode: code,
        truncated,
      });
    });
  });
}

export async function POST(request: Request) {
  let body: {
    program?: string;
    args?: unknown;
    timeoutMs?: number;
    maxOutputBytes?: number;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const program = body.program?.trim() ?? '';
  if (!PROGRAMS.has(program)) {
    return NextResponse.json(
      { error: `Program is not allowlisted: ${program || '(empty)'}` },
      { status: 400 },
    );
  }
  let args: string[];
  try {
    args = validateArgs(program, body.args);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400 },
    );
  }
  const executable = await findPluginExecutable(program);
  if (!executable) {
    return NextResponse.json(
      { error: `Executable not found in PATH: ${program}` },
      { status: 503 },
    );
  }
  const timeoutMs =
    typeof body.timeoutMs === 'number' && Number.isFinite(body.timeoutMs)
      ? Math.max(1_000, Math.min(30_000, Math.floor(body.timeoutMs)))
      : 15_000;
  const maxOutputBytes =
    typeof body.maxOutputBytes === 'number' &&
    Number.isFinite(body.maxOutputBytes)
      ? Math.max(4_096, Math.min(512 * 1024, Math.floor(body.maxOutputBytes)))
      : 128 * 1024;
  try {
    return NextResponse.json({
      program,
      args,
      cwd: process.cwd(),
      timeoutMs,
      maxOutputBytes,
      ...(await runCommand({
        executable,
        program,
        args,
        timeoutMs,
        maxOutputBytes,
      })),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
