import { NextResponse } from 'next/server';
import { setMcpEnabled } from '@/lib/mcp-token-store.server';
import { clearMcpRuntime } from '@/lib/mcp-runtime.server';

export async function POST(request: Request) {
  let body: { enabled?: boolean };
  try {
    body = (await request.json()) as { enabled?: boolean };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  const enabled = body.enabled === true;
  if (!enabled) clearMcpRuntime();
  return NextResponse.json({ enabled: await setMcpEnabled(enabled) });
}
