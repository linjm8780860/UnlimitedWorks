'use client';

import {
  Bot,
  Check,
  Copy,
  Download,
  LoaderCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useShellStore } from '@/features/app-shell/shell-store';
import { useProEntitlementStore } from '@/features/settings/pro-entitlement-store';
import { useSettingsStore } from '@/features/settings/settings-store';
import { recordRuntimeLog } from '@/features/settings/runtime-log-store';
import { SettingsToggle } from '@/features/settings/components/settings-controls';

type McpToken = {
  id: string;
  label: string;
  preview: string;
  createdAt: number;
};

type McpConnection = {
  client_id: string;
  client_name: string;
  connected_at: number;
  last_seen_at: number;
};

type McpSettingsPayload = {
  enabled: boolean;
  tokens: McpToken[];
  bridgePath: string;
  connections: McpConnection[];
};

const TOKEN_PLACEHOLDER = '在这里填入你的Unlimited Works MCP Token';
const BRIDGE_PATH_PLACEHOLDER =
  '在这里填入 uwMcpHttpBridge.mjs 的绝对路径';

function httpConfig(token: string) {
  return JSON.stringify(
    {
      mcpServers: {
        'unlimited-works-local': {
          transport: 'http',
          url: `${window.location.origin}/api/mcp`,
          headers: {
            Authorization: `Bearer ${token.trim() || TOKEN_PLACEHOLDER}`,
          },
        },
      },
    },
    null,
    2,
  );
}

function bridgeConfig(token: string, bridgePath: string) {
  return JSON.stringify(
    {
      mcpServers: {
        'unlimited-works-local': {
          command: 'node',
          args: [
            bridgePath || BRIDGE_PATH_PLACEHOLDER,
            `${window.location.origin}/api/mcp`,
            token.trim() || TOKEN_PLACEHOLDER,
          ],
        },
      },
    },
    null,
    2,
  );
}

function downloadConfig(content: string) {
  const url = URL.createObjectURL(
    new Blob([content], { type: 'application/json' }),
  );
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = '.mcp.json';
  anchor.click();
  URL.revokeObjectURL(url);
}

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return;
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    textarea.remove();
  }
}

export function McpSettings() {
  const settings = useSettingsStore();
  const updateSettings = settings.updateSettings;
  const setSettingsTab = useShellStore((state) => state.setSettingsTab);
  const proUnlocked = useProEntitlementStore(
    (state) => state.localResearchUnlocked,
  );
  const [tokens, setTokens] = useState<McpToken[]>([]);
  const [connections, setConnections] = useState<McpConnection[]>([]);
  const [bridgePath, setBridgePath] = useState('');
  const [label, setLabel] = useState('');
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [creating, setCreating] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [status, setStatus] = useState('');
  const enabled = settings.mcpServerEnabled;

  const loadInfo = useCallback(async () => {
    try {
      const response = await fetch('/api/mcp/tokens', { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = (await response.json()) as McpSettingsPayload;
      setTokens(payload.tokens ?? []);
      setConnections(payload.connections ?? []);
      setBridgePath(payload.bridgePath ?? '');
      if (
        typeof payload.enabled === 'boolean' &&
        payload.enabled !== useSettingsStore.getState().mcpServerEnabled
      ) {
        updateSettings({ mcpServerEnabled: payload.enabled });
      }
    } catch (error) {
      recordRuntimeLog('WARN', 'mcp', 'Unable to load MCP settings', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, [updateSettings]);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  useEffect(() => {
    if (!enabled) return;
    const interval = window.setInterval(() => void loadInfo(), 4_000);
    return () => window.clearInterval(interval);
  }, [enabled, loadInfo]);

  const updateEnabled = async (nextEnabled: boolean) => {
    if (nextEnabled && !proUnlocked) {
      setSettingsTab('UW Pro');
      return;
    }
    setToggling(true);
    const previous = enabled;
    updateSettings({ mcpServerEnabled: nextEnabled });
    try {
      const response = await fetch('/api/mcp/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setStatus(nextEnabled ? 'MCP 服务端已启用' : 'MCP 服务端已停用');
      await loadInfo();
    } catch (error) {
      updateSettings({ mcpServerEnabled: previous });
      setStatus(
        `无法更新 MCP 状态：${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    } finally {
      setToggling(false);
    }
  };

  const createToken = async () => {
    if (creating) return;
    setCreating(true);
    setStatus('');
    try {
      const response = await fetch('/api/mcp/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: label.trim() || 'default' }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = (await response.json()) as {
        token: string;
        record: McpToken;
      };
      const runtimeClientId =
        document.documentElement.dataset.mcpRuntimeClientId;
      const runtimeReady =
        document.documentElement.dataset.mcpRuntimeReady === 'true';
      if (runtimeClientId && runtimeReady) {
        for (let attempt = 0; attempt < 10; attempt += 1) {
          const binding = await fetch('/api/mcp/runtime', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'bind-token',
              token: payload.token,
              clientId: runtimeClientId,
            }),
          })
            .then((bindingResponse) =>
              bindingResponse.ok ? bindingResponse.json() : null,
            )
            .catch(() => null);
          if (binding?.bound === true) break;
          await new Promise<void>((resolve) =>
            window.setTimeout(resolve, 250),
          );
        }
      }
      setCreatedToken(payload.token);
      setLabel('');
      setCopied(false);
      await loadInfo();
    } catch (error) {
      setStatus(
        `Token 生成失败：${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    } finally {
      setCreating(false);
    }
  };

  const revokeToken = async (id: string) => {
    try {
      const response = await fetch(
        `/api/mcp/tokens?id=${encodeURIComponent(id)}`,
        { method: 'DELETE' },
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await loadInfo();
      setStatus('Token 已撤销');
    } catch (error) {
      setStatus(
        `Token 撤销失败：${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  };

  const exportConfig = (kind: 'http' | 'bridge') => {
    const content =
      kind === 'http'
        ? httpConfig(createdToken ?? '')
        : bridgeConfig(createdToken ?? '', bridgePath);
    downloadConfig(content);
    setStatus(
      createdToken
        ? `已导出 ${
            kind === 'http' ? 'HTTP 直连' : 'stdio bridge'
          }配置并写入当前 Token`
        : `已导出 ${
            kind === 'http' ? 'HTTP 直连' : 'stdio bridge'
          }配置模板，请填入 Token`,
    );
  };

  return (
    <div className="rounded-xl border border-zinc-200 p-3 dark:border-white/10">
      <div className="text-sm font-semibold">MCP 服务端</div>
      <p className="mt-1 text-[10px] leading-4 text-zinc-500">
        允许外部 AI Agent（如 Claude Desktop、Cursor）通过 MCP
        协议远程操作画布
      </p>
      <div className="mt-3">
        <SettingsToggle
          title="启用 MCP Server"
          description="开启后，外部 Agent 可通过 Token 连接并操作画布节点；此功能需要 UW Pro"
          checked={enabled}
          onChange={(nextEnabled) => void updateEnabled(nextEnabled)}
          boxed={false}
        />
      </div>
      {toggling && (
        <div className="mt-2 flex items-center gap-1.5 text-[10px] text-zinc-400">
          <LoaderCircle size={11} className="animate-spin" />
          正在更新服务端状态
        </div>
      )}
      {enabled && (
        <div className="mt-3 space-y-3 border-t border-zinc-100 pt-3 dark:border-white/[.07]">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <span>
              端口 {window.location.port || (window.location.protocol === 'https:' ? '443' : '80')}
            </span>
            <span>·</span>
            <span
              className={
                connections.length > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : ''
              }
            >
              {connections.length > 0
                ? `${connections.length} 个 Agent 已连接`
                : '无连接'}
            </span>
          </div>
          {connections.length > 0 && (
            <div className="space-y-1 text-xs text-zinc-500">
              {connections.map((connection) => (
                <div
                  key={connection.client_id}
                  className="flex items-center gap-1.5"
                >
                  <Bot size={12} className="text-violet-500" />
                  <span>{connection.client_name}</span>
                </div>
              ))}
            </div>
          )}
          {createdToken && (
            <div className="rounded-lg border border-zinc-200 bg-violet-50 p-2.5 dark:border-white/10 dark:bg-violet-500/10">
              <div className="mb-1.5 text-xs font-medium text-violet-700 dark:text-violet-300">
                Token 已生成（仅显示一次，请立即复制）
              </div>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all text-xs text-zinc-700 dark:text-zinc-300">
                  {createdToken}
                </code>
                <button
                  type="button"
                  title="复制"
                  onClick={() => {
                    void copyText(createdToken).then(() => {
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 2_000);
                    });
                  }}
                  className="shrink-0 rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                >
                  {copied ? (
                    <Check size={14} className="text-emerald-500" />
                  ) : (
                    <Copy size={14} />
                  )}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setCreatedToken(null)}
                className="mt-2 text-xs text-zinc-500 hover:underline"
              >
                我已复制，关闭此提示
              </button>
            </div>
          )}
          {tokens.length > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-medium text-zinc-500">
                已生成的 Token
              </div>
              {tokens.map((token) => (
                <div
                  key={token.id}
                  className="flex items-center justify-between rounded-md bg-zinc-50 px-2 py-1.5 dark:bg-white/5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs text-zinc-800 dark:text-zinc-200">
                      {token.label}
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      {token.preview} · 永久有效
                    </div>
                  </div>
                  <button
                    type="button"
                    title="撤销"
                    onClick={() => void revokeToken(token.id)}
                    className="shrink-0 rounded p-1 text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-500/20"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2">
            <input
              type="text"
              aria-label="Token 标签（可选）"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void createToken();
              }}
              placeholder="Token 标签（可选）"
              className="h-8 min-w-0 flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs text-zinc-800 outline-none placeholder:text-zinc-400 focus:ring-1 focus:ring-violet-500/50 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200"
            />
            <button
              type="button"
              disabled={creating}
              onClick={() => void createToken()}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-violet-50 px-2.5 text-xs font-medium text-violet-700 transition-colors hover:bg-violet-100 disabled:opacity-50 dark:bg-violet-500/20 dark:text-violet-300 dark:hover:bg-violet-500/30"
            >
              {creating ? (
                <LoaderCircle size={12} className="animate-spin" />
              ) : (
                <Plus size={12} />
              )}
              生成
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportConfig('http')}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-zinc-100 px-2.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-200/80 dark:bg-white/[.08] dark:text-zinc-200 dark:hover:bg-white/[.12]"
            >
              <Download size={12} />
              导出 HTTP 直连配置
            </button>
            <button
              type="button"
              onClick={() => exportConfig('bridge')}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-zinc-100 px-2.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-200/80 dark:bg-white/[.08] dark:text-zinc-200 dark:hover:bg-white/[.12]"
            >
              <Download size={12} />
              导出 Bridge 配置
            </button>
          </div>
          <div className="text-[11px] text-zinc-400">
            {status ||
              '导出 .mcp.json 示例到本地；若当前会话刚生成 Token，会自动写入该 Token。'}
          </div>
        </div>
      )}
    </div>
  );
}
