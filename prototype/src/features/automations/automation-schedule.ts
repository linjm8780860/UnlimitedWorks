import type {
  Automation,
  AutomationSchedule,
  AutomationStatus,
  AutomationType,
} from '@/lib/types';

export const AUTOMATION_MAX_ITEMS = 20;
export const AUTOMATION_MIN_INTERVAL_MS = 1_000;

export const automationTypeLabels: Record<AutomationType, string> = {
  after: 'N 秒后一次',
  every: '固定间隔',
  daily: '每天定时',
  weekly: '每周定时',
  cron: 'cron 表达式',
};

const weekdayMap: Record<string, number> = {
  周日: 7,
  周一: 1,
  周二: 2,
  周三: 3,
  周四: 4,
  周五: 5,
  周六: 6,
};

const CRON_SEARCH_MINUTES = 366 * 24 * 60;

export function parseAutomationInterval(value: string) {
  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*(s|m|h|d)?$/i);
  if (!match) return 0;
  const amount = Number(match[1]);
  const unit = (match[2] ?? 'm').toLowerCase();
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (unit === 's') return amount * 1_000;
  if (unit === 'h') return amount * 60 * 60 * 1_000;
  if (unit === 'd') return amount * 24 * 60 * 60 * 1_000;
  return amount * 60 * 1_000;
}

export function parseAutomationTime(value: string) {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] ?? 0);
  if (hour > 23 || minute > 59 || second > 59) return null;
  return { hour, minute, second };
}

function parseCronField(value: string, minimum: number, maximum: number) {
  const values = new Set<number>();
  for (const rawPart of value.split(',')) {
    const part = rawPart.trim();
    if (!part) return null;
    const [rangePart, stepPart] = part.split('/');
    const step = stepPart === undefined ? 1 : Math.floor(Number(stepPart));
    if (!Number.isFinite(step) || step <= 0) return null;

    let start = minimum;
    let end = maximum;
    if (rangePart !== '*') {
      const bounds = rangePart.split('-');
      start = Math.floor(Number(bounds[0]));
      end = bounds.length > 1 ? Math.floor(Number(bounds[1])) : start;
      if (
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        start < minimum ||
        end > maximum ||
        start > end
      ) {
        return null;
      }
    }
    for (let current = start; current <= end; current += step) {
      values.add(current);
    }
  }
  return values.size > 0 ? values : null;
}

export function parseCronExpression(expression: string) {
  const parts = expression.trim().split(/\s+/);
  if (parts.length !== 5) return null;
  const minutes = parseCronField(parts[0], 0, 59);
  const hours = parseCronField(parts[1], 0, 23);
  const days = parseCronField(parts[2], 1, 31);
  const months = parseCronField(parts[3], 1, 12);
  const weekdays = parseCronField(parts[4].replace(/7/g, '0'), 0, 6);
  return minutes && hours && days && months && weekdays
    ? { minutes, hours, days, months, weekdays }
    : null;
}

export function cronMatches(expression: string, date: Date) {
  const schedule = parseCronExpression(expression);
  if (!schedule) return false;
  return (
    schedule.minutes.has(date.getMinutes()) &&
    schedule.hours.has(date.getHours()) &&
    schedule.days.has(date.getDate()) &&
    schedule.months.has(date.getMonth() + 1) &&
    schedule.weekdays.has(date.getDay())
  );
}

function nextCronRunAt(expression: string, from: number) {
  const probe = new Date(from);
  probe.setSeconds(0, 0);
  probe.setMinutes(probe.getMinutes() + 1);
  for (let index = 0; index < CRON_SEARCH_MINUTES; index += 1) {
    if (cronMatches(expression, probe)) return probe.getTime();
    probe.setMinutes(probe.getMinutes() + 1);
  }
  return null;
}

export function validateAutomationSchedule(schedule: AutomationSchedule) {
  if (schedule.kind === 'after' || schedule.kind === 'every') {
    return Number.isFinite(schedule.intervalMs) &&
      schedule.intervalMs >= AUTOMATION_MIN_INTERVAL_MS
      ? null
      : '间隔必须至少为 1 秒。';
  }
  if (schedule.kind === 'daily') {
    return parseAutomationTime(schedule.time)
      ? null
      : '时间格式应为 HH:mm。';
  }
  if (schedule.kind === 'weekly') {
    if (!parseAutomationTime(schedule.time)) return '时间格式应为 HH:mm。';
    if (
      schedule.weekdays.length === 0 ||
      schedule.weekdays.some(
        (day) => !Number.isInteger(day) || day < 1 || day > 7,
      )
    ) {
      return '每周计划至少需要一个有效星期。';
    }
    return null;
  }
  return parseCronExpression(schedule.expression)
    ? null
    : 'cron 表达式需要 5 个合法字段。';
}

export function nextAutomationRunAt(
  automation: Automation,
  from = Date.now(),
) {
  const schedule = automation.schedule;
  if (schedule.kind === 'after') {
    if (automation.lastAt !== undefined) return null;
    return (
      automation.createdAt +
      Math.max(AUTOMATION_MIN_INTERVAL_MS, schedule.intervalMs)
    );
  }
  if (schedule.kind === 'every') {
    const interval = Math.max(AUTOMATION_MIN_INTERVAL_MS, schedule.intervalMs);
    const next = (automation.lastAt ?? automation.createdAt) + interval;
    return next <= from ? from + interval : next;
  }
  if (schedule.kind === 'cron') {
    return nextCronRunAt(schedule.expression, from);
  }
  const time = parseAutomationTime(schedule.time);
  if (!time) return null;
  if (schedule.kind === 'daily') {
    const next = new Date(from);
    next.setHours(time.hour, time.minute, time.second, 0);
    if (next.getTime() <= from) next.setDate(next.getDate() + 1);
    return next.getTime();
  }
  for (let offset = 0; offset < 8; offset += 1) {
    const next = new Date(from);
    next.setHours(time.hour, time.minute, time.second, 0);
    next.setDate(next.getDate() + offset);
    const weekday = next.getDay() === 0 ? 7 : next.getDay();
    if (schedule.weekdays.includes(weekday) && next.getTime() > from) {
      return next.getTime();
    }
  }
  return null;
}

export function resolveAutomationStatus(
  automation: Automation,
  nextAt: number | null,
): AutomationStatus {
  if (automation.lastError) return 'error';
  if (automation.schedule.kind === 'after' && automation.lastAt !== undefined) {
    return 'ended';
  }
  return nextAt === null ? 'inactive' : 'active';
}

export function refreshAutomationSchedule(
  automation: Automation,
  from = Date.now(),
): Automation {
  const nextAt = nextAutomationRunAt(automation, from);
  return {
    ...automation,
    nextAt: nextAt ?? undefined,
    status: resolveAutomationStatus(automation, nextAt),
  };
}

export function automationIsDue(automation: Automation, now = Date.now()) {
  if (automation.status === 'inactive' || automation.status === 'error') {
    return false;
  }
  if (automation.nextAt === undefined) {
    const nextAt = nextAutomationRunAt(automation, now);
    return nextAt !== null && nextAt <= now;
  }
  return automation.nextAt <= now;
}

export function automationStatus(
  automation: Automation,
  now = Date.now(),
): AutomationStatus {
  return (
    automation.status ??
    resolveAutomationStatus(automation, nextAutomationRunAt(automation, now))
  );
}

export function describeAutomationSchedule(automation: Automation) {
  return automationTypeLabels[automation.schedule.kind];
}

export function describeAutomationNextRun(
  automation: Automation,
  from = Date.now(),
) {
  if (automation.status === 'ended') return '已结束';
  const nextAt = automation.nextAt ?? nextAutomationRunAt(automation, from);
  if (nextAt === null || nextAt === undefined) return '未排期';
  try {
    return new Date(nextAt).toLocaleString();
  } catch {
    return String(nextAt);
  }
}

export function migrateLegacySchedule(
  type: string,
  expression: string,
): AutomationSchedule | null {
  const value = expression.trim();
  if (type === 'once') {
    const seconds = Number(value);
    return Number.isFinite(seconds)
      ? {
          kind: 'after',
          intervalMs: Math.max(AUTOMATION_MIN_INTERVAL_MS, seconds * 1_000),
        }
      : null;
  }
  if (type === 'interval') {
    const intervalMs = parseAutomationInterval(value);
    return intervalMs >= AUTOMATION_MIN_INTERVAL_MS
      ? { kind: 'every', intervalMs }
      : null;
  }
  if (type === 'daily') {
    return parseAutomationTime(value)
      ? { kind: 'daily', time: value }
      : null;
  }
  if (type === 'weekly') {
    const weekly = value.match(/^(周[一二三四五六日])\s+(\d{1,2}:\d{2})$/);
    if (weekly && parseAutomationTime(weekly[2])) {
      return {
        kind: 'weekly',
        time: weekly[2],
        weekdays: [weekdayMap[weekly[1]]],
      };
    }
    return parseAutomationTime(value)
      ? { kind: 'weekly', time: value, weekdays: [1] }
      : null;
  }
  if (type === 'cron' && parseCronExpression(value)) {
    return { kind: 'cron', expression: value };
  }
  if (type === 'after' || type === 'every') {
    const intervalMs = Number(value);
    return Number.isFinite(intervalMs)
      ? {
          kind: type,
          intervalMs: Math.max(AUTOMATION_MIN_INTERVAL_MS, intervalMs),
        }
      : null;
  }
  return null;
}
