'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { AssetItem, CanvasNode } from '@/lib/types';
import { executeCanvasNode } from './canvas-node-executors';
import {
  generationKindForNode,
  useGenerationTaskStore,
} from './generation-task-store';
import { recordRuntimeLog } from '@/features/settings/runtime-log-store';
import { ProviderTaskTerminalError } from '@/lib/provider-generation';

type CanvasNodeRunnerOptions = {
  selectedModel: string;
  updateNode: (id: string, patch: Partial<CanvasNode>) => void;
  addAsset: (asset: AssetItem) => Promise<void>;
  pushToast: (
    message: string,
    tone?: 'default' | 'success' | 'error',
    title?: string,
  ) => void;
};

export function useCanvasNodeRunner({
  selectedModel,
  updateNode,
  addAsset,
  pushToast,
}: CanvasNodeRunnerOptions) {
  const controllersRef = useRef(new Map<string, AbortController>());

  useEffect(() => {
    const controllers = controllersRef.current;
    return () => {
      for (const controller of controllers.values()) controller.abort();
      controllers.clear();
    };
  }, []);

  const runNode = useCallback(
    async (
      node: CanvasNode,
      inputAssets: AssetItem[] = [],
      execution: { operation?: 'video-quality-enhance' } = {},
    ) => {
      controllersRef.current.get(node.id)?.abort();
      const controller = new AbortController();
      controllersRef.current.set(node.id, controller);
      const previousStatus = node.status;
      const taskId = useGenerationTaskStore.getState().startTask({
        nodeId: node.id,
        nodeType: node.type,
        kind: generationKindForNode(node.type),
        title: node.title,
        model: node.model,
        prompt: node.prompt || node.content,
      });
      recordRuntimeLog('INFO', 'canvas-runner', `Started ${node.type} node`, {
        nodeId: node.id,
        taskId,
        model: node.model,
      });
      updateNode(node.id, { status: 'running' });

      try {
        const result = await executeCanvasNode({
          node,
          selectedModel,
          operation: execution.operation,
          signal: controller.signal,
          inputAssets,
          onProgress: (message) =>
            updateNode(node.id, {
              content: message,
              status: 'running',
            }),
          onProviderTask: (providerTaskId, apiBaseUrl, provider = 'bytedance') =>
            useGenerationTaskStore.getState().updateTask(taskId, {
              providerTaskId,
              apiBaseUrl,
              provider,
            }),
        });
        if (controller.signal.aborted) {
          useGenerationTaskStore.getState().updateTask(taskId, {
            status: 'cancelled',
          });
          updateNode(node.id, { status: previousStatus });
          return;
        }
        if (result.asset) await addAsset(result.asset);
        updateNode(node.id, {
          status: 'complete',
          content: result.content,
          ...(result.asset ? { assetId: result.asset.id } : {}),
          ...(result.tripo ? { tripo: result.tripo } : {}),
        });
        useGenerationTaskStore.getState().updateTask(taskId, {
          status: 'succeeded',
          ...(result.asset ? { assetId: result.asset.id } : {}),
          ...(result.provider ? { provider: result.provider } : {}),
          ...(result.providerTaskId
            ? { providerTaskId: result.providerTaskId }
            : {}),
          ...(result.apiBaseUrl ? { apiBaseUrl: result.apiBaseUrl } : {}),
        });
        recordRuntimeLog('INFO', 'canvas-runner', `Completed ${node.type} node`, {
          nodeId: node.id,
          taskId,
          assetId: result.asset?.id,
        });
        if (result.toast) {
          pushToast(result.toast, 'success', result.toastTitle);
        }
      } catch (error) {
        if (controller.signal.aborted) {
          useGenerationTaskStore.getState().updateTask(taskId, {
            status: 'cancelled',
          });
          updateNode(node.id, { status: previousStatus });
          return;
        }
        const message = error instanceof Error ? error.message : String(error);
        const terminalStatus =
          error instanceof ProviderTaskTerminalError
            ? error.status
            : 'failed';
        if (terminalStatus === 'cancelled') {
          useGenerationTaskStore.getState().updateTask(taskId, {
            status: 'cancelled',
            error: message,
          });
          updateNode(node.id, { status: previousStatus });
          pushToast(message, 'default', `${node.title}已取消`);
          return;
        }
        updateNode(node.id, {
          status: 'error',
          content: `生成失败：${message}`,
        });
        useGenerationTaskStore.getState().updateTask(taskId, {
          status: terminalStatus,
          error: message,
        });
        recordRuntimeLog('ERROR', 'canvas-runner', message, {
          nodeId: node.id,
          taskId,
        });
        pushToast(message, 'error', `${node.title}执行失败`);
      } finally {
        if (controllersRef.current.get(node.id) === controller) {
          controllersRef.current.delete(node.id);
        }
      }
    },
    [addAsset, pushToast, selectedModel, updateNode],
  );
  const abortNode = useCallback((nodeId: string) => {
    controllersRef.current.get(nodeId)?.abort();
  }, []);
  const abortNodes = useCallback((nodeIds: string[]) => {
    for (const nodeId of nodeIds) {
      controllersRef.current.get(nodeId)?.abort();
    }
  }, []);
  return { runNode, abortNode, abortNodes };
}
