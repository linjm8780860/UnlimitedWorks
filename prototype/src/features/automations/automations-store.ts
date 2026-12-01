'use client';

import { create } from 'zustand';
import { createId } from '@/lib/id';
import type {
  Automation,
  AutomationSchedule,
  AutomationStatus,
} from '@/lib/types';
import { migrateLegacyAutomationsStore } from '@/features/shared/legacy-migration';
import {
  AUTOMATION_MAX_ITEMS,
  AUTOMATION_MIN_INTERVAL_MS,
  migrateLegacySchedule,
  refreshAutomationSchedule,
} from '@/features/automations/automation-schedule';
import {
  normalizeAutomationRuntimeSettings,
  readReferenceAutomationSettings,
} from '@/features/automations/automation-settings';
import { usePluginSettingsStore } from '@/features/plugins/plugin-settings-store';

migrateLegacyAutomationsStore();

const STORAGE_KEY = 'uw-next-automations-domain';
const REFERENCE_PLANS_KEY = 'uw.plugin.uw.schedule.items.v1';

type RawRecord = Record<string, unknown>;

function finiteNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function normalizeSchedule(raw: RawRecord): AutomationSchedule | null {
  const direct = raw.schedule;
  const candidate =
    direct && typeof direct === 'object' ? (direct as RawRecord) : raw;
  const kind =
    typeof candidate.kind === 'string'
      ? candidate.kind
      : typeof raw.type === 'string'
        ? raw.type
        : null;
  if (
    kind === 'after' ||
    kind === 'every' ||
    kind === 'daily' ||
    kind === 'weekly' ||
    kind === 'cron'
  ) {
    if (kind === 'after' || kind === 'every') {
      const numeric =
        finiteNumber(candidate.intervalMs) ??
        finiteNumber(candidate.interval_ms) ??
        finiteNumber(raw.expression);
      if (numeric === undefined) {
        return migrateLegacySchedule(raw.type as string, raw.expression as string);
      }
      return {
        kind,
        intervalMs: Math.max(AUTOMATION_MIN_INTERVAL_MS, numeric),
      };
    }
    if (kind === 'daily') {
      return {
        kind,
        time:
          typeof candidate.time === 'string'
            ? candidate.time
            : typeof raw.expression === 'string'
              ? raw.expression
              : '09:00',
      };
    }
    if (kind === 'weekly') {
      const weekdays = Array.isArray(candidate.weekdays)
        ? candidate.weekdays
            .map((day) => Number(day))
            .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7)
        : [1];
      return {
        kind,
        time:
          typeof candidate.time === 'string'
            ? candidate.time
            : '09:00',
        weekdays,
      };
    }
    return {
      kind,
      expression:
        typeof candidate.expression === 'string'
          ? candidate.expression
          : typeof raw.expression === 'string'
            ? raw.expression
            : '',
    };
  }

  return typeof raw.type === 'string' && typeof raw.expression === 'string'
    ? migrateLegacySchedule(raw.type, raw.expression)
    : null;
}

function normalizeAutomation(raw: unknown, now = Date.now()): Automation | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as RawRecord;
  const prompt =
    typeof record.prompt === 'string'
      ? record.prompt.trim()
      : typeof record.content === 'string'
        ? record.content.trim()
        : '';
  if (!prompt) return null;
  const schedule = normalizeSchedule(record);
  if (!schedule) return null;
  const createdAt =
    finiteNumber(record.createdAt) ??
    finiteNumber(record.created_at) ??
    now;
  const title =
    typeof record.title === 'string' && record.title.trim()
      ? record.title.trim()
      : prompt.slice(0, 40);
  const persistedStatus =
    record.status === 'active' ||
    record.status === 'ended' ||
    record.status === 'inactive' ||
    record.status === 'error'
      ? (record.status as AutomationStatus)
      : undefined;
  const persistedNextAt = finiteNumber(record.nextAt);
  const automation: Automation = {
    id:
      typeof record.id === 'string' && record.id
        ? record.id
        : createId('automation'),
    title,
    prompt,
    schedule,
    createdAt,
    nextAt: persistedNextAt,
    status: persistedNextAt === undefined ? undefined : persistedStatus ?? 'active',
    lastAt:
      finiteNumber(record.lastAt) ??
      finiteNumber(record.lastRunAt) ??
      finiteNumber(record.last_run_at),
    lastCheckedAt: finiteNumber(record.lastCheckedAt),
    lastRunAt: finiteNumber(record.lastRunAt),
    lastSuccessAt: finiteNumber(record.lastSuccessAt),
    lastError:
      typeof record.lastError === 'string' ? record.lastError : undefined,
    lastResult:
      typeof record.lastResult === 'string' ? record.lastResult : undefined,
    runCount: finiteNumber(record.runCount),
    nativeTaskId:
      typeof record.nativeTaskId === 'string'
        ? record.nativeTaskId
        : undefined,
    nativeTaskSignature:
      typeof record.nativeTaskSignature === 'string'
        ? record.nativeTaskSignature
        : undefined,
    nativeTaskError:
      typeof record.nativeTaskError === 'string'
        ? record.nativeTaskError
        : undefined,
  };
  if (record.enabled === false) {
    return {
      ...automation,
      nextAt: undefined,
      status: 'inactive',
    };
  }
  if (persistedNextAt !== undefined) {
    return {
      ...automation,
      status:
        automation.lastError !== undefined
          ? 'error'
          : persistedStatus ?? 'active',
    };
  }
  return refreshAutomationSchedule(automation, now);
}

function readRecords(key: string): unknown[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as
      | { state?: { automations?: unknown } }
      | unknown[];
    if (Array.isArray(parsed)) return parsed;
    return Array.isArray(parsed.state?.automations)
      ? parsed.state.automations
      : [];
  } catch {
    return [];
  }
}

export function normalizePersistedAutomations(
  records: unknown[],
  now = Date.now(),
) {
  return records
    .map((record) => normalizeAutomation(record, now))
    .filter((record): record is Automation => Boolean(record))
    .slice(0, AUTOMATION_MAX_ITEMS);
}

export function readPersistedAutomations() {
  const canonical = readRecords(STORAGE_KEY);
  const reference = canonical.length === 0 ? readRecords(REFERENCE_PLANS_KEY) : [];
  const automations = normalizePersistedAutomations(
    canonical.length > 0 ? canonical : reference,
  );
  return automations.length > 0 ? automations : null;
}

function writePersistedAutomations(automations: Automation[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: { automations },
        version: 3,
      }),
    );
  } catch {
    // The in-memory schedule remains usable when storage is unavailable.
  }
}

type AutomationsState = {
  automations: Automation[];
  checkRequestId: number;
  checkRequestIds: string[] | null;
  addAutomation: (
    automation: Omit<Automation, 'id' | 'createdAt'>,
  ) => Automation;
  updateAutomation: (id: string, patch: Partial<Automation>) => void;
  removeAutomation: (id: string) => void;
  requestCheck: (automationIds?: string[]) => void;
  hydrateAutomations: () => void;
};

export const useAutomationsStore = create<AutomationsState>()((set, get) => ({
  automations: [],
  checkRequestId: 0,
  checkRequestIds: null,
  addAutomation: (automation) => {
    const now = Date.now();
    const settings = normalizeAutomationRuntimeSettings(
      usePluginSettingsStore.getState().values.schedule,
    );
    const next = refreshAutomationSchedule(
      {
        ...automation,
        id: createId('automation'),
        createdAt: now,
      },
      now,
    );
    const automations = [next, ...get().automations].slice(
      0,
      settings.maxItems,
    );
    writePersistedAutomations(automations);
    set({ automations });
    return next;
  },
  updateAutomation: (id, patch) => {
    const now = Date.now();
    const automations = get().automations.map((item) =>
      item.id === id
        ? refreshAutomationSchedule({ ...item, ...patch }, now)
        : item,
    );
    writePersistedAutomations(automations);
    set({ automations });
  },
  removeAutomation: (id) => {
    const automations = get().automations.filter((item) => item.id !== id);
    writePersistedAutomations(automations);
    set({ automations });
  },
  requestCheck: (automationIds) =>
    set((state) => ({
      checkRequestId: state.checkRequestId + 1,
      checkRequestIds: automationIds ? [...automationIds] : null,
    })),
  hydrateAutomations: () => {
    const pluginSettings = usePluginSettingsStore.getState();
    if (pluginSettings.values.schedule?.enabled === undefined) {
      const reference = readReferenceAutomationSettings();
      pluginSettings.setSetting(
        'schedule',
        'enabled',
        reference?.enabled ?? true,
      );
      pluginSettings.setSetting(
        'schedule',
        'maxItems',
        reference?.maxItems ?? AUTOMATION_MAX_ITEMS,
      );
    }
    if (get().automations.length > 0) return;
    const automations = readPersistedAutomations();
    if (automations) set({ automations });
  },
}));
