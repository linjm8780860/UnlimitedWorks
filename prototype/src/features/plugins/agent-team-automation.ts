'use client';

import type { AutomationSchedule, AutomationType } from '@/lib/types';
import {
  parseAutomationInterval,
  parseAutomationTime,
  validateAutomationSchedule,
} from '@/features/automations/automation-schedule';
import { useAutomationsStore } from '@/features/automations/automations-store';
import { useAgentTeamStore } from './agent-team-store';

const AUTOMATION_TYPES = new Set<AutomationType>([
  'after',
  'every',
  'daily',
  'weekly',
  'cron',
]);

export type AgentTeamAutomationInput = {
  title?: string;
  kind?: AutomationType;
  type?: AutomationType | 'once' | 'interval';
  expression?: string;
  intervalMs?: number;
  time?: string;
  weekdays?: number[];
  content?: string;
};

function normalizeAutomationType(value: unknown): AutomationType {
  if (value === 'once') return 'after';
  if (value === 'interval') return 'every';
  return typeof value === 'string' &&
    AUTOMATION_TYPES.has(value as AutomationType)
    ? (value as AutomationType)
    : 'after';
}

export function createAgentTeamTaskAutomation(
  taskId: string,
  input: AgentTeamAutomationInput = {},
) {
  const taskStore = useAgentTeamStore.getState();
  useAutomationsStore.getState().hydrateAutomations();
  const task = taskStore.tasks.find((item) => item.id === taskId);
  if (!task) throw new Error(`Team task not found: ${taskId}`);
  if (task.automationId) {
    const existing = useAutomationsStore
      .getState()
      .automations.find((automation) => automation.id === task.automationId);
    if (existing) {
      return { automation: existing, task, created: false };
    }
  }

  const type = normalizeAutomationType(input.kind ?? input.type);
  const expression =
    typeof input.expression === 'string' && input.expression.trim()
      ? input.expression.trim()
      : '60';
  let schedule: AutomationSchedule;
  if (type === 'after' || type === 'every') {
    const intervalMs =
      typeof input.intervalMs === 'number' && Number.isFinite(input.intervalMs)
        ? input.intervalMs
        : type === 'after'
          ? Number(expression) * 1_000
          : parseAutomationInterval(expression);
    schedule = {
      kind: type,
      intervalMs:
        Number.isFinite(intervalMs) && intervalMs > 0 ? intervalMs : 60_000,
    };
  } else if (type === 'daily' || type === 'weekly') {
    const time =
      typeof input.time === 'string' && parseAutomationTime(input.time)
        ? input.time
        : parseAutomationTime(expression)
          ? expression
          : '09:00';
    schedule =
      type === 'daily'
        ? { kind: 'daily', time }
        : {
            kind: 'weekly',
            time,
            weekdays:
              Array.isArray(input.weekdays) && input.weekdays.length > 0
                ? input.weekdays
                : [1],
          };
  } else {
    schedule = { kind: 'cron', expression };
  }
  const scheduleError = validateAutomationSchedule(schedule);
  if (scheduleError) throw new Error(scheduleError);
  const title =
    typeof input.title === 'string' && input.title.trim()
      ? input.title.trim()
      : `任务自动化 · ${task.title}`;
  const content =
    typeof input.content === 'string' && input.content.trim()
      ? input.content.trim()
      : `执行团队任务「${task.title}」：${
          task.description || '推进任务并给出结果。'
        }`;
  const automation = useAutomationsStore.getState().addAutomation({
    title,
    prompt: content,
    schedule,
  });
  const updatedTask = taskStore.updateTask(taskId, {
    automationId: automation.id,
  });
  return { automation, task: updatedTask, created: true };
}

export function removeAgentTeamTask(taskId: string) {
  const taskStore = useAgentTeamStore.getState();
  const automationStore = useAutomationsStore.getState();
  automationStore.hydrateAutomations();
  const task = taskStore.tasks.find((item) => item.id === taskId);
  taskStore.removeTask(taskId);
  if (
    task?.automationId &&
    !taskStore.tasks.some(
      (candidate) =>
        candidate.id !== taskId &&
        candidate.automationId === task.automationId,
    )
  ) {
    automationStore.removeAutomation(task.automationId);
  }
}
