'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createId } from '@/lib/id';
import { appDefaults } from '@/lib/catalog';
import type {
  ApiKeyColor,
  RunningHubSite,
  RunningHubSiteCredentials,
  RunningHubWorkflowConfig,
  WorkflowApp,
  WorkflowCategory,
} from '@/lib/types';

const keyColors: ApiKeyColor[] = [
  'violet',
  'blue',
  'emerald',
  'amber',
  'rose',
  'cyan',
  'orange',
  'zinc',
];

function cloneApps(apps: WorkflowApp[]) {
  return structuredClone(apps);
}

function normalizeCredentials(
  credentials?: RunningHubSiteCredentials,
): RunningHubSiteCredentials {
  const seen = new Set<string>();
  const apiKeys = (credentials?.apiKeys ?? [])
    .filter((entry) => entry.id && !seen.has(entry.id) && seen.add(entry.id))
    .map((entry, index) => ({
      ...entry,
      key: entry.key ?? '',
      label: entry.label.trim() || `Key ${index + 1}`,
      color: entry.color ?? keyColors[index % keyColors.length],
    }));
  const activeKeyId = apiKeys.some(
    (entry) => entry.id === credentials?.activeKeyId,
  )
    ? credentials?.activeKeyId
    : apiKeys[0]?.id;
  return {
    apiKeys,
    ...(activeKeyId ? { activeKeyId } : {}),
  };
}

function normalizeRunningHubConfig(
  config?: RunningHubWorkflowConfig,
  legacyKey = '',
): RunningHubWorkflowConfig {
  const activeSite = config?.activeSite === 'ai' ? 'ai' : 'cn';
  const sites = {
    cn: normalizeCredentials(config?.sites?.cn),
    ai: normalizeCredentials(config?.sites?.ai),
  };
  const key = legacyKey.trim();
  if (sites.cn.apiKeys.length === 0 && key) {
    const entry = {
      id: createId('runninghub-key'),
      key,
      label: 'Key 1',
      color: keyColors[0] as ApiKeyColor,
    };
    sites.cn.apiKeys = [entry];
    sites.cn.activeKeyId = entry.id;
  }
  return { activeSite, sites };
}

function defaultRunningHubConfig() {
  return normalizeRunningHubConfig(
    appDefaults.runningHubWorkflowConfig,
    appDefaults.workflowApiKeys?.RunningHUB ?? '',
  );
}

type WorkflowAppState = {
  workflowApps: WorkflowApp[];
  workflowCategories: WorkflowCategory[];
  runningHubWorkflowConfig: RunningHubWorkflowConfig;
  addWorkflowApp: (app: WorkflowApp) => void;
  updateWorkflowApp: (id: string, app: WorkflowApp) => void;
  removeWorkflowApp: (id: string) => void;
  reorderWorkflowApps: (provider: string, orderedIds: string[]) => void;
  setWorkflowCategories: (categories: WorkflowCategory[]) => void;
  setRunningHubWorkflowSite: (site: RunningHubSite) => void;
  setRunningHubWorkflowSiteCredentials: (
    site: RunningHubSite,
    credentials: RunningHubSiteCredentials,
  ) => void;
  restoreWorkflowDefaults: () => void;
};

export const useWorkflowAppStore = create<WorkflowAppState>()(
  persist(
    (set) => ({
      workflowApps: cloneApps(appDefaults.workflowApps),
      workflowCategories: structuredClone(appDefaults.workflowCategories),
      runningHubWorkflowConfig: defaultRunningHubConfig(),
      addWorkflowApp: (app) =>
        set((state) => ({
          workflowApps: [...state.workflowApps, structuredClone(app)],
        })),
      updateWorkflowApp: (id, app) =>
        set((state) => ({
          workflowApps: state.workflowApps.map((item) =>
            item.id === id ? structuredClone(app) : item,
          ),
        })),
      removeWorkflowApp: (id) =>
        set((state) => ({
          workflowApps: state.workflowApps.filter((item) => item.id !== id),
        })),
      reorderWorkflowApps: (provider, orderedIds) =>
        set((state) => {
          const order = new Map(orderedIds.map((id, index) => [id, index]));
          const selected = state.workflowApps
            .filter((app) => app.provider === provider)
            .sort(
              (left, right) =>
                (order.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
                (order.get(right.id) ?? Number.MAX_SAFE_INTEGER),
            );
          let index = 0;
          return {
            workflowApps: state.workflowApps.map((app) =>
              app.provider === provider ? selected[index++] : app,
            ),
          };
        }),
      setWorkflowCategories: (workflowCategories) =>
        set({ workflowCategories: structuredClone(workflowCategories) }),
      setRunningHubWorkflowSite: (activeSite) =>
        set((state) => ({
          runningHubWorkflowConfig: {
            ...state.runningHubWorkflowConfig,
            activeSite,
          },
        })),
      setRunningHubWorkflowSiteCredentials: (site, credentials) =>
        set((state) => ({
          runningHubWorkflowConfig: {
            ...state.runningHubWorkflowConfig,
            sites: {
              ...state.runningHubWorkflowConfig.sites,
              [site]: normalizeCredentials(credentials),
            },
          },
        })),
      restoreWorkflowDefaults: () =>
        set({
          workflowApps: cloneApps(appDefaults.workflowApps),
          workflowCategories: structuredClone(appDefaults.workflowCategories),
          runningHubWorkflowConfig: defaultRunningHubConfig(),
        }),
    }),
    {
      name: 'uw-next-workflow-app-domain',
      version: 2,
      migrate: (persisted) => {
        const state = persisted as Partial<WorkflowAppState>;
        return {
          workflowApps:
            state.workflowApps && state.workflowApps.length > 0
              ? cloneApps(state.workflowApps)
              : cloneApps(appDefaults.workflowApps),
          workflowCategories:
            state.workflowCategories && state.workflowCategories.length > 0
              ? structuredClone(state.workflowCategories)
              : structuredClone(appDefaults.workflowCategories),
          runningHubWorkflowConfig: normalizeRunningHubConfig(
            state.runningHubWorkflowConfig,
            appDefaults.workflowApiKeys?.RunningHUB ?? '',
          ),
        };
      },
      partialize: (state) => ({
        workflowApps: state.workflowApps,
        workflowCategories: state.workflowCategories,
        runningHubWorkflowConfig: state.runningHubWorkflowConfig,
      }),
    },
  ),
);

export function runningHubActiveKey(config: RunningHubWorkflowConfig) {
  const credentials = config.sites[config.activeSite];
  return (
    credentials.apiKeys.find(
      (entry) => entry.id === credentials.activeKeyId,
    ) ?? credentials.apiKeys[0]
  );
}

export function runningHubBaseUrl(site: RunningHubSite) {
  return site === 'ai'
    ? 'https://www.runninghub.ai'
    : 'https://www.runninghub.cn';
}

export function runningHubSiteLabel(site: RunningHubSite) {
  return site === 'ai' ? '国际站' : 'CN 站';
}

export function createRunningHubApiKey(index: number) {
  return {
    id: createId('runninghub-key'),
    key: '',
    label: `Key ${index + 1}`,
    color: keyColors[index % keyColors.length],
  };
}
