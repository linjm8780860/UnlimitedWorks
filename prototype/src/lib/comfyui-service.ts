import type { WorkflowApp } from '@/lib/types';

type ComfyUiResponse = {
  error?: string;
  status?: {
    online: boolean;
    version?: string;
    device?: string;
    vram?: number;
    error?: string;
  };
  workflows?: string[];
  app?: WorkflowApp;
};

async function requestComfyUi(
  body: Record<string, unknown>,
): Promise<ComfyUiResponse> {
  const response = await fetch('/api/comfyui', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  const payload = (await response.json()) as ComfyUiResponse;
  if (!response.ok) {
    throw new Error(payload.error || `ComfyUI request failed with ${response.status}`);
  }
  return payload;
}

export async function checkComfyUiStatus(baseUrl: string) {
  const response = await requestComfyUi({
    action: 'status',
    baseUrl,
  });
  return response.status ?? { online: false };
}

export async function listComfyUiWorkflows(baseUrl: string) {
  const response = await requestComfyUi({
    action: 'list-workflows',
    baseUrl,
  });
  return response.workflows ?? [];
}

export async function synchronizeComfyUiWorkflow(
  baseUrl: string,
  workflowName: string,
) {
  const response = await requestComfyUi({
    action: 'sync-workflow',
    baseUrl,
    workflowName,
  });
  if (!response.app) throw new Error('ComfyUI 未返回工作流配置');
  return response.app;
}
