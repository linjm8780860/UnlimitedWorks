import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { NextResponse } from 'next/server';
import { findPluginExecutable } from '@/lib/plugin-executable.server';

const execFileAsync = promisify(execFile);
const MAX_VIDEO_BYTES = 32 * 1024 * 1024;
const MAX_FRAME_BYTES = 24 * 1024 * 1024;

function decodeVideoDataUrl(value: unknown) {
  if (typeof value !== 'string') throw new Error('dataUrl is required');
  const match = value.match(
    /^data:(video\/(?:mp4|webm|quicktime|x-matroska));base64,([A-Za-z0-9+/=\s]+)$/,
  );
  if (!match) {
    throw new Error('dataUrl must contain a supported base64 video payload');
  }
  const bytes = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (bytes.length === 0) throw new Error('Video payload is empty');
  if (bytes.length > MAX_VIDEO_BYTES) {
    throw new Error('Video payload exceeds the 32 MiB limit');
  }
  const extension =
    match[1] === 'video/webm'
      ? '.webm'
      : match[1] === 'video/quicktime'
        ? '.mov'
        : match[1] === 'video/x-matroska'
          ? '.mkv'
          : '.mp4';
  return { bytes, extension, mimeType: match[1] };
}

function runFrameExtraction(input: {
  executable: string;
  filePath: string;
  timestamp: number;
}) {
  return new Promise<Buffer>((resolve, reject) => {
    const child = spawn(
      input.executable,
      [
        '-v',
        'error',
        '-ss',
        String(input.timestamp),
        '-i',
        input.filePath,
        '-frames:v',
        '1',
        '-f',
        'image2pipe',
        '-vcodec',
        'png',
        'pipe:1',
      ],
      { windowsHide: true },
    );
    const chunks: Buffer[] = [];
    let size = 0;
    let stderr = '';
    const timeout = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('Frame extraction timed out'));
    }, 20_000);
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_FRAME_BYTES) {
        child.kill('SIGKILL');
        reject(new Error('Extracted frame exceeds the 24 MiB limit'));
        return;
      }
      chunks.push(chunk);
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      stderr = `${stderr}${chunk}`.slice(-8_000);
    });
    child.on('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on('exit', (code) => {
      clearTimeout(timeout);
      if (code === 0 && size > 0) resolve(Buffer.concat(chunks));
      else reject(new Error(stderr.trim() || `FFmpeg exited with ${code}`));
    });
  });
}

export async function POST(request: Request) {
  let body: {
    action?: 'probe' | 'frame';
    dataUrl?: string;
    timestamp?: number;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  let decoded: ReturnType<typeof decodeVideoDataUrl>;
  try {
    decoded = decodeVideoDataUrl(body.dataUrl);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400 },
    );
  }
  const ffprobe = await findPluginExecutable('ffprobe');
  const ffmpeg = body.action === 'frame'
    ? await findPluginExecutable('ffmpeg')
    : undefined;
  if (!ffprobe || (body.action === 'frame' && !ffmpeg)) {
    return NextResponse.json(
      { error: 'FFmpeg/FFprobe dependency is unavailable' },
      { status: 503 },
    );
  }
  const filePath = path.join(
    os.tmpdir(),
    `unlimited-works-${randomUUID()}${decoded.extension}`,
  );
  await writeFile(filePath, decoded.bytes);
  try {
    if (body.action === 'frame') {
      const timestamp =
        typeof body.timestamp === 'number' && Number.isFinite(body.timestamp)
          ? Math.max(0, body.timestamp)
          : 0;
      const frame = await runFrameExtraction({
        executable: ffmpeg!,
        filePath,
        timestamp,
      });
      return NextResponse.json({
        dataUrl: `data:image/png;base64,${frame.toString('base64')}`,
        timestamp,
        bytes: frame.length,
      });
    }
    const result = await execFileAsync(
      ffprobe,
      [
        '-v',
        'error',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        filePath,
      ],
      { timeout: 20_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
    );
    const metadata = JSON.parse(result.stdout) as Record<string, unknown>;
    return NextResponse.json({
      metadata,
      mimeType: decoded.mimeType,
      bytes: decoded.bytes.length,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  } finally {
    await unlink(filePath).catch(() => undefined);
  }
}
