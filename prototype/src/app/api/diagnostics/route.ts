import { NextResponse } from 'next/server';

type DiagnosticTarget = {
  id?: string;
  label?: string;
  url?: string;
};

type CloudinaryCredentials = {
  cloudName?: string;
  apiKey?: string;
  apiSecret?: string;
};

function normalizeTarget(value: DiagnosticTarget) {
  const url = value.url?.trim() ?? '';
  if (!url) throw new Error('Target URL is required');
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only HTTP(S) endpoints are supported');
  }
  return {
    id: value.id?.trim() || url,
    label: value.label?.trim() || parsed.hostname,
    url: parsed.toString(),
  };
}

async function probe(target: ReturnType<typeof normalizeTarget>) {
  const startedAt = performance.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(target.url, {
      method: 'GET',
      headers: {
        Accept: 'application/json, text/plain, */*',
        'User-Agent': 'Unlimited-Works-Diagnostics/1.0',
      },
      redirect: 'follow',
      cache: 'no-store',
      signal: controller.signal,
    });
    return {
      ...target,
      ok: true,
      status: response.status,
      latencyMs: Math.round(performance.now() - startedAt),
    };
  } catch (error) {
    return {
      ...target,
      ok: false,
      latencyMs: Math.round(performance.now() - startedAt),
      error:
        error instanceof Error && error.name === 'AbortError'
          ? 'Connection timed out after 8 seconds'
          : error instanceof Error
            ? error.message
            : 'Connection failed',
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function probeCloudinary(credentials: CloudinaryCredentials) {
  const cloudName = credentials.cloudName?.trim() ?? '';
  const apiKey = credentials.apiKey?.trim() ?? '';
  const apiSecret = credentials.apiSecret?.trim() ?? '';
  if (!cloudName || !apiKey || !apiSecret) {
    return {
      ok: false,
      latencyMs: 0,
      error: 'Cloudinary Cloud Name, API Key, and API Secret are required',
    };
  }
  const startedAt = performance.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/resources/image?max_results=1`,
      {
        method: 'GET',
        headers: {
          Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}`,
          Accept: 'application/json',
          'User-Agent': 'Unlimited-Works-Diagnostics/1.0',
        },
        cache: 'no-store',
        signal: controller.signal,
      },
    );
    return {
      ok: response.ok,
      status: response.status,
      latencyMs: Math.round(performance.now() - startedAt),
      ...(response.ok
        ? {}
        : {
            error: `Cloudinary request returned ${response.status}`,
          }),
    };
  } catch (error) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - startedAt),
      error:
        error instanceof Error && error.name === 'AbortError'
          ? 'Cloudinary connection timed out after 8 seconds'
          : error instanceof Error
            ? error.message
            : 'Cloudinary connection failed',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function POST(request: Request) {
  let body: {
    targets?: DiagnosticTarget[];
    cloudinary?: CloudinaryCredentials;
  };
  try {
    body = (await request.json()) as {
      targets?: DiagnosticTarget[];
      cloudinary?: CloudinaryCredentials;
    };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const source = Array.isArray(body.targets) ? body.targets.slice(0, 12) : [];
  if (source.length === 0 && !body.cloudinary) {
    return NextResponse.json({ error: 'At least one target is required' }, { status: 400 });
  }
  let targets: Array<ReturnType<typeof normalizeTarget>>;
  try {
    targets = source.map(normalizeTarget);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Invalid target' },
      { status: 400 },
    );
  }
  const [results, cloudinary] = await Promise.all([
    targets.length > 0 ? Promise.all(targets.map(probe)) : Promise.resolve([]),
    body.cloudinary ? probeCloudinary(body.cloudinary) : Promise.resolve(undefined),
  ]);
  return NextResponse.json({
    results,
    ...(cloudinary ? { cloudinary } : {}),
  });
}
