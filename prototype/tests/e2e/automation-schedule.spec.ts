import { expect, test } from '@playwright/test';
import {
  nextAutomationRunAt,
  parseCronExpression,
  refreshAutomationSchedule,
  validateAutomationSchedule,
} from '@/features/automations/automation-schedule';
import { normalizeAutomationRuntimeSettings } from '@/features/automations/automation-settings';
import { normalizePersistedAutomations } from '@/features/automations/automations-store';
import type { Automation } from '@/lib/types';

const baseAutomation = (
  overrides: Partial<Automation> = {},
): Automation => ({
  id: 'automation-test',
  title: '测试计划',
  prompt: '执行测试任务',
  schedule: { kind: 'after', intervalMs: 60_000 },
  createdAt: new Date(2026, 0, 1, 9, 0, 0).getTime(),
  ...overrides,
});

test('resolves the reference five schedule kinds deterministically', () => {
  const createdAt = baseAutomation().createdAt;
  const after = baseAutomation({ createdAt });
  expect(nextAutomationRunAt(after, createdAt + 1)).toBe(createdAt + 60_000);

  const every = baseAutomation({
    createdAt,
    schedule: { kind: 'every', intervalMs: 60_000 },
  });
  expect(nextAutomationRunAt(every, createdAt + 120_000)).toBe(
    createdAt + 180_000,
  );

  const dailyTime = new Date(2026, 0, 1, 9, 30, 0).getTime();
  const daily = baseAutomation({
    createdAt: dailyTime,
    schedule: { kind: 'daily', time: '09:00' },
  });
  expect(nextAutomationRunAt(daily, dailyTime)).toBe(
    new Date(2026, 0, 2, 9, 0, 0).getTime(),
  );

  const monday = new Date(2026, 0, 5, 10, 0, 0).getTime();
  const weekly = baseAutomation({
    createdAt: monday,
    schedule: { kind: 'weekly', time: '09:00', weekdays: [1] },
  });
  expect(nextAutomationRunAt(weekly, monday)).toBe(
    new Date(2026, 0, 12, 9, 0, 0).getTime(),
  );

  const cron = baseAutomation({
    createdAt: dailyTime,
    schedule: { kind: 'cron', expression: '0 9 * * *' },
  });
  expect(nextAutomationRunAt(cron, dailyTime)).toBe(
    new Date(2026, 0, 2, 9, 0, 0).getTime(),
  );
});

test('marks one-shot plans ended and invalid schedules inactive', () => {
  const completed = refreshAutomationSchedule(
    baseAutomation({ lastAt: baseAutomation().createdAt + 60_000 }),
    baseAutomation().createdAt + 120_000,
  );
  expect(completed.nextAt).toBeUndefined();
  expect(completed.status).toBe('ended');

  const invalid = refreshAutomationSchedule(
    baseAutomation({ schedule: { kind: 'daily', time: '25:00' } }),
  );
  expect(invalid.nextAt).toBeUndefined();
  expect(invalid.status).toBe('inactive');
  expect(validateAutomationSchedule(invalid.schedule)).not.toBeNull();
});

test('parses bounded cron fields and rejects malformed ranges', () => {
  expect(parseCronExpression('*/15 9-18 * * 1-5')).not.toBeNull();
  expect(parseCronExpression('0 9 * * 7')).not.toBeNull();
  expect(parseCronExpression('0 24 * * *')).toBeNull();
  expect(parseCronExpression('0 9 * *')).toBeNull();
});

test('migrates the existing scalar automation domain into schedules', () => {
  const createdAt = new Date(2026, 0, 1, 9, 0, 0).getTime();
  const [automation] = normalizePersistedAutomations(
    [
      {
        id: 'legacy-v2',
        title: '',
        type: 'interval',
        expression: '30m',
        content: '检查发布清单',
        enabled: true,
        createdAt,
      },
    ],
    createdAt,
  );
  expect(automation.title).toBe('检查发布清单');
  expect(automation.prompt).toBe('检查发布清单');
  expect(automation.schedule).toEqual({
    kind: 'every',
    intervalMs: 30 * 60_000,
  });
  expect(automation.nextAt).toBe(createdAt + 30 * 60_000);
});

test('preserves due reference-plan nextAt values during hydration', () => {
  const createdAt = new Date(2026, 0, 1, 9, 0, 0).getTime();
  const persistedNextAt = createdAt + 5_000;
  const [automation] = normalizePersistedAutomations(
    [
      {
        id: 'reference-plan',
        kind: 'after',
        title: '参考计划',
        prompt: '执行参考任务',
        intervalMs: 60_000,
        nextAt: persistedNextAt,
        status: 'active',
      },
    ],
    createdAt + 10_000,
  );
  expect(automation.createdAt).toBe(createdAt + 10_000);
  expect(automation.nextAt).toBe(persistedNextAt);
  expect(automation.status).toBe('active');
});

test('normalizes plugin-level enabled and capacity settings', () => {
  expect(normalizeAutomationRuntimeSettings(undefined)).toEqual({
    enabled: true,
    maxItems: 20,
  });
  expect(
    normalizeAutomationRuntimeSettings({ enabled: false, maxItems: 75 }),
  ).toEqual({ enabled: false, maxItems: 50 });
  expect(
    normalizeAutomationRuntimeSettings({ enabled: true, maxItems: 0 }),
  ).toEqual({ enabled: true, maxItems: 1 });
});
