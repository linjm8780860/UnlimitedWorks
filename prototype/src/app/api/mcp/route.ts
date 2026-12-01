import { NextResponse } from 'next/server';
import { CANVAS_MCP_TOOL_DEFINITIONS } from '@/features/canvas/canvas-mcp-tools';
import { queueMcpToolCall } from '@/lib/mcp-runtime.server';
import {
  isMcpEnabled,
  resolveMcpToken,
} from '@/lib/mcp-token-store.server';

type JsonRpcRequest = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
};

function rpcError(
  id: JsonRpcRequest['id'],
  code: number,
  message: string,
  status = 200,
) {
  return NextResponse.json(
    {
      jsonrpc: '2.0',
      id: id ?? null,
      error: { code, message },
    },
    { status },
  );
}

function bearerToken(request: Request) {
  const authorization = request.headers.get('authorization') ?? '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() ?? '';
}

export async function POST(request: Request) {
  const token = bearerToken(request);
  const tokenRecord = token ? await resolveMcpToken(token) : null;
  if (!tokenRecord) {
    return rpcError(null, -32001, 'Invalid MCP Token', 401);
  }
  if (!(await isMcpEnabled())) {
    return rpcError(null, -32002, 'MCP server is disabled', 503);
  }
  let body: JsonRpcRequest;
  try {
    body = (await request.json()) as JsonRpcRequest;
  } catch {
    return rpcError(null, -32700, 'Parse error', 400);
  }
  if (body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
    return rpcError(body.id, -32600, 'Invalid Request', 400);
  }
  if (body.id === undefined) {
    return new NextResponse(null, { status: 202 });
  }
  if (body.method === 'initialize') {
    return NextResponse.json({
      jsonrpc: '2.0',
      id: body.id,
      result: {
        protocolVersion:
          typeof body.params?.protocolVersion === 'string'
            ? body.params.protocolVersion
            : '2024-11-05',
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: 'unlimited-works-local',
          version: '0.3.967',
        },
        instructions:
          'Open Unlimited Works Canvas in a browser before invoking canvas tools.',
      },
    });
  }
  if (body.method === 'ping') {
    return NextResponse.json({ jsonrpc: '2.0', id: body.id, result: {} });
  }
  if (body.method === 'tools/list') {
    return NextResponse.json({
      jsonrpc: '2.0',
      id: body.id,
      result: { tools: CANVAS_MCP_TOOL_DEFINITIONS },
    });
  }
  if (body.method === 'tools/call') {
    const name =
      typeof body.params?.name === 'string' ? body.params.name.trim() : '';
    const args =
      body.params?.arguments &&
      typeof body.params.arguments === 'object' &&
      !Array.isArray(body.params.arguments)
        ? (body.params.arguments as Record<string, unknown>)
        : {};
    if (
      !CANVAS_MCP_TOOL_DEFINITIONS.some((tool) => tool.name === name)
    ) {
      return rpcError(body.id, -32602, `Unknown tool: ${name || '(empty)'}`);
    }
    try {
      const result = await queueMcpToolCall(name, args, tokenRecord.id);
      return NextResponse.json({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          content: [
            {
              type: 'text',
              text:
                typeof result === 'string'
                  ? result
                  : JSON.stringify(result, null, 2),
            },
          ],
          structuredContent: result,
          isError: false,
        },
      });
    } catch (error) {
      return NextResponse.json({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          content: [
            {
              type: 'text',
              text: error instanceof Error ? error.message : String(error),
            },
          ],
          isError: true,
        },
      });
    }
  }
  return rpcError(body.id, -32601, 'Method not found');
}

export async function GET() {
  return NextResponse.json(
    {
      error:
        'This MCP endpoint accepts JSON-RPC POST requests. Use the exported bridge for stdio clients.',
    },
    { status: 405, headers: { Allow: 'POST' } },
  );
}
