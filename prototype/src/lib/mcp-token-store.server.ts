import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export type McpTokenRecord = {
  id: string;
  label: string;
  preview: string;
  hash: string;
  createdAt: number;
};

type McpAuthState = {
  enabled: boolean;
  tokens: McpTokenRecord[];
};

const statePath = process.env.UW_MCP_AUTH_STATE_PATH
  ? path.resolve(process.env.UW_MCP_AUTH_STATE_PATH)
  : path.join(process.cwd(), '.cache', 'mcp-auth.json');
const cacheDirectory = path.dirname(statePath);
const bridgePath = process.env.UW_MCP_BRIDGE_PATH
  ? path.resolve(process.env.UW_MCP_BRIDGE_PATH)
  : path.join(process.cwd(), 'scripts', 'uwMcpHttpBridge.mjs');

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function previewToken(token: string) {
  return `${token.slice(0, 10)}…${token.slice(-4)}`;
}

async function readState(): Promise<McpAuthState> {
  try {
    const raw = await readFile(statePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<McpAuthState>;
    return {
      enabled: parsed.enabled === true,
      tokens: Array.isArray(parsed.tokens)
        ? parsed.tokens.filter(
            (token): token is McpTokenRecord =>
              typeof token?.id === 'string' &&
              typeof token.label === 'string' &&
              typeof token.preview === 'string' &&
              typeof token.hash === 'string' &&
              typeof token.createdAt === 'number',
          )
        : [],
    };
  } catch {
    return { enabled: false, tokens: [] };
  }
}

async function writeState(state: McpAuthState) {
  await mkdir(cacheDirectory, { recursive: true });
  const temporary = `${statePath}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(state, null, 2), 'utf8');
  await rename(temporary, statePath);
}

export async function listMcpTokens() {
  const state = await readState();
  return {
    enabled: state.enabled,
    tokens: state.tokens.map(({ hash: _hash, ...token }) => token),
    bridgePath,
  };
}

export async function createMcpToken(label: string) {
  const state = await readState();
  const token = `uwmcp_${randomBytes(32).toString('base64url')}`;
  const record: McpTokenRecord = {
    id: randomUUID(),
    label: label.trim() || 'default',
    preview: previewToken(token),
    hash: hashToken(token),
    createdAt: Date.now(),
  };
  state.tokens.push(record);
  await writeState(state);
  return {
    token,
    record: {
      id: record.id,
      label: record.label,
      preview: record.preview,
      createdAt: record.createdAt,
    },
  };
}

export async function revokeMcpToken(id: string) {
  const state = await readState();
  state.tokens = state.tokens.filter((token) => token.id !== id);
  await writeState(state);
  return listMcpTokens();
}

export async function setMcpEnabled(enabled: boolean) {
  const state = await readState();
  state.enabled = enabled;
  await writeState(state);
  return state.enabled;
}

export async function isMcpEnabled() {
  return (await readState()).enabled;
}

export async function validateMcpToken(token: string) {
  if (!token.trim()) return false;
  const state = await readState();
  const hash = hashToken(token.trim());
  return state.tokens.some((record) => record.hash === hash);
}

export async function resolveMcpToken(token: string) {
  if (!token.trim()) return null;
  const state = await readState();
  const hash = hashToken(token.trim());
  return state.tokens.find((record) => record.hash === hash) ?? null;
}
