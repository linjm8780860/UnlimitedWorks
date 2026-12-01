'use client';

import { Clock3, Play, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  automationTypeLabels,
  describeAutomationNextRun,
  describeAutomationSchedule,
  validateAutomationSchedule,
} from '@/features/automations/automation-schedule';
import { normalizeAutomationRuntimeSettings } from '@/features/automations/automation-settings';
import {
  readPersistedAutomations,
  useAutomationsStore,
} from '@/features/automations/automations-store';
import { cancelAutomationNativeTask } from '@/features/automations/automation-desktop';
import { usePluginSettingsStore } from '@/features/plugins/plugin-settings-store';
import { useSettingsStore } from '@/features/settings/settings-store';
import type {
  Automation,
  AutomationSchedule,
  AutomationType,
} from '@/lib/types';

const inputClassName =
  'mt-1 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-sm text-zinc-800 outline-none focus:border-zinc-400 dark:border-white/10 dark:bg-white/[.04] dark:text-zinc-200 dark:focus:border-white/30';

export function AutomationsPage() {
  const automations = useAutomationsStore((state) => state.automations);
  const addAutomation = useAutomationsStore((state) => state.addAutomation);
  const removeAutomation = useAutomationsStore(
    (state) => state.removeAutomation,
  );
  const requestCheck = useAutomationsStore((state) => state.requestCheck);
  const hydrateAutomations = useAutomationsStore(
    (state) => state.hydrateAutomations,
  );
  const pluginScheduleSettings = usePluginSettingsStore(
    (state) => state.values.schedule,
  );
  const setPluginSetting = usePluginSettingsStore(
    (state) => state.setSetting,
  );
  const runtimeSettings = normalizeAutomationRuntimeSettings(
    pluginScheduleSettings,
  );
  const automationPollingEnabled = runtimeSettings.enabled;
  const updateSettings = useSettingsStore((state) => state.updateSettings);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [kind, setKind] = useState<AutomationType>('daily');
  const [intervalMinutes, setIntervalMinutes] = useState('60');
  const [time, setTime] = useState('09:00');
  const [cron, setCron] = useState('0 9 * * 1-5');
  const [error, setError] = useState('');
  const [persistedSnapshot, setPersistedSnapshot] = useState<
    Automation[] | null
  >(null);
  const visibleAutomations =
    automations.length > 0 ? automations : persistedSnapshot ?? [];

  useEffect(() => {
    hydrateAutomations();
    setPersistedSnapshot(readPersistedAutomations());
  }, [hydrateAutomations]);

  const buildSchedule = (): AutomationSchedule => {
    if (kind === 'after' || kind === 'every') {
      return {
        kind,
        intervalMs: Math.max(1, Number(intervalMinutes) || 1) * 60_000,
      };
    }
    if (kind === 'daily') return { kind, time };
    if (kind === 'weekly') return { kind, time, weekdays: [1] };
    return { kind, expression: cron };
  };

  const submit = () => {
    setError('');
    const prompt = content.trim();
    if (!prompt) {
      setError('请填写任务内容；cron 表达式需为五段且合法。');
      return;
    }
    const schedule = buildSchedule();
    if (validateAutomationSchedule(schedule)) {
      setError('计划已保存但暂时未排期（表达式或时间不合法）。');
    }
    addAutomation({
      title: title.trim() || prompt.slice(0, 40),
      prompt,
      schedule,
    });
    setTitle('');
    setContent('');
  };

  return (
    <div className="mx-auto max-w-4xl px-8 py-7">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">自动化任务</h1>
          <p className="mt-1 text-sm text-zinc-400">
            按设定的时间或周期，在会话中自动执行任务。
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-zinc-400">
          <input
            type="checkbox"
            className="size-[13px] accent-zinc-200"
            checked={automationPollingEnabled}
            onChange={(event) => {
              setPluginSetting('schedule', 'enabled', event.target.checked);
              updateSettings({
                automationPollingEnabled: event.target.checked,
              });
            }}
          />
          启用轮询
        </label>
      </header>

      <section className="mt-6 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-white/[.06] dark:bg-white/[.03]">
        <h2 className="text-sm font-medium">新建计划</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <label className="text-xs text-zinc-400">
            标题
            <input
              className={inputClassName}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="例如：每日发布清单"
            />
          </label>
          <label className="text-xs text-zinc-400">
            类型
            <select
              className={inputClassName}
              value={kind}
              onChange={(event) => setKind(event.target.value as AutomationType)}
            >
              {(Object.keys(automationTypeLabels) as AutomationType[]).map(
                (item) => (
                  <option key={item} value={item}>
                    {automationTypeLabels[item]}
                  </option>
                ),
              )}
            </select>
          </label>
          {(kind === 'after' || kind === 'every') && (
            <label className="text-xs text-zinc-400">
              间隔（分钟）
              <input
                type="number"
                min={1}
                className={inputClassName}
                value={intervalMinutes}
                onChange={(event) => setIntervalMinutes(event.target.value)}
              />
            </label>
          )}
          {(kind === 'daily' || kind === 'weekly') && (
            <label className="text-xs text-zinc-400">
              时间（HH:mm）
              <input
                className={inputClassName}
                value={time}
                onChange={(event) => setTime(event.target.value)}
              />
            </label>
          )}
          {kind === 'cron' && (
            <label className="text-xs text-zinc-400">
              cron（分 时 日 月 周）
              <input
                className={inputClassName}
                value={cron}
                onChange={(event) => setCron(event.target.value)}
              />
            </label>
          )}
          <label className="text-xs text-zinc-400 md:col-span-2">
            任务内容（到点送入会话的提示词）
            <textarea
              className={`${inputClassName} h-20 resize-none`}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="例如：检查今天的发布清单并汇总未完成项。"
            />
          </label>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm text-amber-500">
            {error}
          </p>
        )}
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={submit}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm text-white dark:bg-white/[.10] dark:text-white"
          >
            <Plus size={15} />
            添加计划
          </button>
          <button
            type="button"
            onClick={() => {
              requestCheck();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm text-zinc-700 disabled:opacity-40 dark:border-white/10 dark:text-zinc-200"
          >
            <Play size={15} />
            立即检查一次
          </button>
        </div>
      </section>

      <section className="mt-6">
        <h2 className="text-sm font-medium">
          已排期 {visibleAutomations.length} 条
        </h2>
        {visibleAutomations.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-400">
            还没有计划。上面的表单会写入与插件相同的数据（localStorage），到点由插件轮询投递进会话。
          </p>
        ) : (
          <ul className="mt-3 grid gap-2">
            {visibleAutomations.map((automation) => (
              <li
                key={automation.id}
                className="flex items-start justify-between gap-4 rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-white/[.06] dark:bg-white/[.02]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    <Clock3 size={14} className="mr-1 inline" />
                    {automation.title}
                  </p>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    {describeAutomationSchedule(automation)} · 下次{' '}
                    {describeAutomationNextRun(automation)}
                    {automation.lastAt
                      ? ` · 上次 ${new Date(automation.lastAt).toLocaleString()}`
                      : ''}
                  </p>
                  <p className="mt-1 line-clamp-2 text-xs text-zinc-400">
                    {automation.prompt}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`删除 ${automation.title}`}
                  onClick={() => {
                    void cancelAutomationNativeTask(automation).finally(() =>
                      removeAutomation(automation.id),
                    );
                  }}
                  className="shrink-0 rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/10"
                >
                  <Trash2 size={15} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="mt-6 text-xs text-zinc-400">
        默认上限 {runtimeSettings.maxItems} 条（可在「插件 → 自动化任务」调整）。
      </p>
    </div>
  );
}
