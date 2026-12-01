'use client';

import { useEffect, useRef } from 'react';
import { useAutomationsStore } from '@/features/automations/automations-store';
import { useSkillsStore } from '@/features/skills/skills-store';
import { withSkillSystemPrompt } from '@/features/skills/skill-runtime';
import { useChatStore } from '@/features/chat/chat-store';
import { useChatSender } from '@/features/chat/chat-service';
import { useShellStore } from '@/features/app-shell/shell-store';
import { automationIsDue } from '@/features/automations/automation-schedule';
import { normalizeAutomationRuntimeSettings } from '@/features/automations/automation-settings';
import { usePluginSettingsStore } from '@/features/plugins/plugin-settings-store';
import type { Automation } from '@/lib/types';

export function AutomationRuntime() {
  const automations = useAutomationsStore((state) => state.automations);
  const updateAutomation = useAutomationsStore((state) => state.updateAutomation);
  const hydrateAutomations = useAutomationsStore(
    (state) => state.hydrateAutomations,
  );
  const createConversation = useChatStore((state) => state.createConversation);
  const pushToast = useShellStore((state) => state.pushToast);
  const sendMessage = useChatSender();
  const runningRef = useRef(new Set<string>());
  const stateRef = useRef({ automations });

  useEffect(() => {
    hydrateAutomations();
  }, [hydrateAutomations]);

  useEffect(() => {
    stateRef.current = { automations };
  }, [automations]);

  useEffect(() => {
    const execute = async (automation: Automation) => {
      if (runningRef.current.has(automation.id)) return;
      runningRef.current.add(automation.id);
      const startedAt = Date.now();
      updateAutomation(automation.id, {
        lastAt: startedAt,
        lastRunAt: startedAt,
        lastCheckedAt: startedAt,
      });
      try {
        const conversation = createConversation(`自动化 · ${automation.title}`);
        pushToast(`已执行计划「${automation.title}」`, 'success', '自动化任务');
        const result = await sendMessage({
          conversationId: conversation.id,
          prompt: automation.prompt,
          history: [],
          systemPrompt: await withSkillSystemPrompt({
            skills: useSkillsStore.getState().skills,
            prompt: automation.prompt,
            systemPrompt:
              '这是 Unlimited Works 自动化任务。请直接执行提示词要求，输出结果和下一步建议。',
          }),
          localFallback:
            '自动化计划已到点触发。当前未配置 API 密钥，因此只创建了本地任务记录。',
        });
        if ('error' in result && result.error) {
          updateAutomation(automation.id, {
            lastCheckedAt: Date.now(),
            lastError: result.error,
            lastResult: result.content,
          });
        } else {
          updateAutomation(automation.id, {
            lastCheckedAt: Date.now(),
            lastSuccessAt: Date.now(),
            lastError: undefined,
            lastResult: result.content,
            runCount: (automation.runCount ?? 0) + 1,
          });
        }
      } catch (error) {
        updateAutomation(automation.id, {
          lastCheckedAt: Date.now(),
          lastError: error instanceof Error ? error.message : String(error),
          lastResult: error instanceof Error ? error.message : String(error),
        });
      } finally {
        runningRef.current.delete(automation.id);
      }
    };

    const check = (requestedIds: string[] | null = null) => {
      const now = new Date();
      const pluginSettings = normalizeAutomationRuntimeSettings(
        usePluginSettingsStore.getState().values.schedule,
      );
      if (!pluginSettings.enabled) return;
      for (const automation of stateRef.current.automations) {
        if (automation.nativeTaskId) continue;
        if (requestedIds && !requestedIds.includes(automation.id)) {
          continue;
        }
        if (automationIsDue(automation, now.getTime())) {
          void execute(automation);
        }
      }
    };
    const timer = window.setInterval(() => check(), 15_000);
    const visibility = () => {
      if (document.visibilityState === 'visible') check();
    };
    const unsubscribe = useAutomationsStore.subscribe((state, previous) => {
      if (state.checkRequestId !== previous.checkRequestId) {
        check(state.checkRequestIds);
      }
    });
    check();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', visibility);
      unsubscribe();
    };
  }, [createConversation, pushToast, sendMessage, updateAutomation]);

  return null;
}

