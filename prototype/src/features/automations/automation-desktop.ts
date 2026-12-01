'use client';

import type { Automation } from '@/lib/types';
import {
  cancelDesktopBackgroundTask,
  detectDesktopBridge,
  scheduleDesktopBackgroundTask,
} from '@/platform/desktop-bridge';

const weekdayLabels = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];

function desktopSchedule(automation: Automation) {
  const schedule = automation.schedule;
  if (schedule.kind === 'after') {
    return {
      type: 'once' as const,
      expression: String(Math.max(1, schedule.intervalMs / 1_000)),
      enabled: true,
    };
  }
  if (schedule.kind === 'every') {
    return {
      type: 'interval' as const,
      expression: `${Math.max(1, schedule.intervalMs / 60_000)}m`,
      enabled: true,
    };
  }
  if (schedule.kind === 'daily') {
    return { type: 'daily' as const, expression: schedule.time, enabled: true };
  }
  if (schedule.kind === 'weekly') {
    const weekday = weekdayLabels[schedule.weekdays[0] ?? 1];
    return {
      type: 'weekly' as const,
      expression: weekday ? `${weekday} ${schedule.time}` : schedule.time,
      enabled: true,
    };
  }
  return {
    type: 'cron' as const,
    expression: schedule.expression,
    enabled: true,
  };
}

export function automationNativeSignature(automation: Automation) {
  const source = [
    automation.title,
    JSON.stringify(automation.schedule),
    automation.prompt,
  ].join('\u0000');
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${automation.schedule.kind}:${(hash >>> 0).toString(36)}`;
}

export async function scheduleAutomationNatively(automation: Automation) {
  const bridge = detectDesktopBridge();
  if (bridge.kind === 'browser' || !bridge.capabilities.backgroundTasks) {
    return null;
  }
  return scheduleDesktopBackgroundTask({
    kind: 'automation',
    label: automation.title,
    prompt: automation.prompt,
    scheduledAt: automation.nextAt,
    schedule: desktopSchedule(automation),
  });
}

export async function cancelAutomationNativeTask(automation: Automation) {
  const bridge = detectDesktopBridge();
  if (
    bridge.kind === 'browser' ||
    !bridge.capabilities.backgroundTasks ||
    !automation.nativeTaskId
  ) {
    return;
  }
  await cancelDesktopBackgroundTask(automation.nativeTaskId);
}
