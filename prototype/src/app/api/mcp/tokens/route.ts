import { NextResponse } from 'next/server';
import {
  createMcpToken,
  listMcpTokens,
  revokeMcpToken,
} from '@/lib/mcp-token-store.server';
import { listMcpRuntimeConnections } from '@/lib/mcp-runtime.server';

export async function GET() {
  return NextResponse.json({
    ...(await listMcpTokens()),
    connections: listMcpRuntimeConnections(),
  });
}

export async function POST(request: Request) {
  let body: { label?: string };
  try {
    body = (await request.json()) as { label?: string };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  return NextResponse.json(await createMcpToken(body.label ?? ''));
}

export async function DELETE(request: Request) {
  const id = new URL(request.url).searchParams.get('id')?.trim() ?? '';
  if (!id) return NextResponse.json({ error: 'Token id is required' }, { status: 400 });
  return NextResponse.json({
    ...(await revokeMcpToken(id)),
    connections: listMcpRuntimeConnections(),
  });
}
