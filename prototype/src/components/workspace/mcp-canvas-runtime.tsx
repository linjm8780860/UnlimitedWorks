'use client';

import { useEffect } from 'react';
import {
  executeCanvasMcpCommand,
  hasCanvasMcpExecutor,
} from '@/features/canvas/canvas-mcp-bridge';
import type { CanvasMcpCommand } from '@/features/canvas/canvas-mcp-tools';
import { recordRuntimeLog } from '@/features/settings/runtime-log-store';

function runtimeClientId() {
  const key = 'uw-mcp-runtime-client-id';
  const existing = sessionStorage.getItem(key);
  if (existing) return existing;
  const next =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `client-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  sessionStorage.setItem(key, next);
  return next;
}

export function McpCanvasRuntime() {
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clientId = runtimeClientId();
    document.documentElement.dataset.mcpRuntimeClientId = clientId;

    const schedule = (delay: number) => {
      if (!cancelled) timer = setTimeout(() => void poll(), delay);
    };
    const disconnect = () => {
      void fetch('/api/mcp/runtime', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'disconnect', clientId }),
        keepalive: true,
      }).catch(() => {});
    };

    const poll = async () => {
      try {
        const ready = hasCanvasMcpExecutor();
        document.documentElement.dataset.mcpRuntimeReady = ready
          ? 'true'
          : 'false';
        const response = await fetch('/api/mcp/runtime', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'poll',
            clientId,
            clientName: 'Unlimited Works Browser',
            ready,
          }),
        });
        const payload = (await response.json().catch(() => ({}))) as {
          enabled?: boolean;
          command?: CanvasMcpCommand | null;
        };
        if (payload.command && !cancelled) {
          try {
            const result = await executeCanvasMcpCommand(payload.command);
            await fetch('/api/mcp/runtime', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'result',
                id: payload.command.id,
                clientId,
                result,
              }),
            });
          } catch (error) {
            const message =
              error instanceof Error ? error.message : String(error);
            recordRuntimeLog('ERROR', 'mcp', 'Remote canvas tool failed', {
              tool: payload.command.toolName,
              error: message,
            });
            await fetch('/api/mcp/runtime', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'result',
                id: payload.command.id,
                clientId,
                error: message,
              }),
            });
          }
        }
        schedule(payload.enabled ? 500 : 1_500);
      } catch {
        schedule(1_500);
      }
    };

    window.addEventListener('pagehide', disconnect);
    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener('pagehide', disconnect);
      if (document.documentElement.dataset.mcpRuntimeClientId === clientId) {
        delete document.documentElement.dataset.mcpRuntimeClientId;
      }
      delete document.documentElement.dataset.mcpRuntimeReady;
      disconnect();
    };
  }, []);

  return null;
}
