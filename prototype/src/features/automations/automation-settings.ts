import { AUTOMATION_MAX_ITEMS } from './automation-schedule';

export type AutomationRuntimeSettings = {
  enabled: boolean;
  maxItems: number;
};

const REFERENCE_SETTINGS_KEY = 'uw.plugin.uw.schedule.settings.v1';

export function normalizeAutomationRuntimeSettings(
  values: Record<string, unknown> | undefined,
): AutomationRuntimeSettings {
  const maxItems = Math.floor(Number(values?.maxItems));
  return {
    enabled: values?.enabled !== false,
    maxItems: Number.isFinite(maxItems)
      ? Math.min(50, Math.max(1, maxItems))
      : AUTOMATION_MAX_ITEMS,
  };
}

export function readReferenceAutomationSettings() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(REFERENCE_SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return normalizeAutomationRuntimeSettings(parsed);
  } catch {
    return null;
  }
}
