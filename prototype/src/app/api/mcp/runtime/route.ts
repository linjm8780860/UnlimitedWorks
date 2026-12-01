import { NextResponse } from 'next/server';
import {
  bindMcpRuntimeToken,
  completeMcpRuntimeCommand,
  disconnectMcpRuntime,
  pollMcpRuntime,
} from '@/lib/mcp-runtime.server';
import { resolveMcpToken } from '@/lib/mcp-token-store.server';

function isSameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    const source = new URL(origin);
    const target = new URL(request.url);
    const loopback = new Set(['127.0.0.1', 'localhost', '::1']);
    return (
      source.port === target.port &&
      (source.hostname === target.hostname ||
        (loopback.has(source.hostname) && loopback.has(target.hostname)))
    );
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: 'Origin is not allowed' }, { status: 403 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (body.action === 'poll') {
    const clientId =
      typeof body.clientId === 'string' ? body.clientId.trim() : '';
    if (!clientId) {
      return NextResponse.json({ error: 'clientId is required' }, { status: 400 });
    }
    return NextResponse.json(
      await pollMcpRuntime({
        clientId,
        clientName:
          typeof body.clientName === 'string'
            ? body.clientName.trim() || 'Unlimited Works Browser'
            : 'Unlimited Works Browser',
        ready: body.ready === true,
      }),
    );
  }
  if (body.action === 'result') {
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const clientId =
      typeof body.clientId === 'string' ? body.clientId.trim() : '';
    if (!id || !clientId) {
      return NextResponse.json(
        { error: 'id and clientId are required' },
        { status: 400 },
      );
    }
    return NextResponse.json(
      completeMcpRuntimeCommand({
        id,
        clientId,
        result: body.result,
        error: typeof body.error === 'string' ? body.error : undefined,
      }),
    );
  }
  if (body.action === 'disconnect') {
    const clientId =
      typeof body.clientId === 'string' ? body.clientId.trim() : '';
    if (!clientId) {
      return NextResponse.json(
        { error: 'clientId is required' },
        { status: 400 },
      );
    }
    return NextResponse.json(disconnectMcpRuntime(clientId));
  }
  if (body.action === 'bind-token') {
    const clientId =
      typeof body.clientId === 'string' ? body.clientId.trim() : '';
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const record = token ? await resolveMcpToken(token) : null;
    if (!clientId || !record) {
      return NextResponse.json(
        { error: 'clientId and valid token are required' },
        { status: 400 },
      );
    }
    return NextResponse.json(bindMcpRuntimeToken(record.id, clientId));
  }
  return NextResponse.json({ error: 'Unknown runtime action' }, { status: 400 });
}
