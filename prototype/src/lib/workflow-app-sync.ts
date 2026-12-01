import type {
  RunningHubSite,
  WorkflowApp,
  WorkflowAppParameter,
} from '@/lib/types';

type SyncResponse = {
  app?: WorkflowApp;
  error?: string;
};

export async function synchronizeRunningHubApp(input: {
  appUrl: string;
  apiKey: string;
  site: RunningHubSite;
}) {
  const response = await fetch('/api/workflow-apps/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    cache: 'no-store',
  });
  const payload = (await response.json()) as SyncResponse;
  if (!response.ok || !payload.app) {
    throw new Error(
      payload.error || `Workflow app sync failed with ${response.status}`,
    );
  }
  return payload.app;
}

export function workflowParameterOptionsLabel(
  parameter: WorkflowAppParameter,
) {
  return (parameter.options ?? [])
    .map((option) =>
      option.label === option.value
        ? option.value
        : `${option.value} = ${option.label}`,
    )
    .join('\n');
}
