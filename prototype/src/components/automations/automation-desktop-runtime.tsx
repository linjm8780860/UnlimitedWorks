'use client';

import { useEffect, useRef } from 'react';
import { useAutomationsStore } from '@/features/automations/automations-store';
import {
  automationNativeSignature,
  cancelAutomationNativeTask,
  scheduleAutomationNatively,
} from '@/features/automations/automation-desktop';
import { normalizeAutomationRuntimeSettings } from '@/features/automations/automation-settings';
import { usePluginSettingsStore } from '@/features/plugins/plugin-settings-store';
import { recordRuntimeLog } from '@/features/settings/runtime-log-store';
import { detectDesktopBridge } from '@/platform/desktop-bridge';

export function AutomationDesktopRuntime() {
  const automations = useAutomationsStore((state) => state.automations);
  const updateAutomation = useAutomationsStore(
    (state) => state.updateAutomation,
  );
  const pluginScheduleSettings = usePluginSettingsStore(
    (state) => state.values.schedule,
  );
  const automationPollingEnabled =
    normalizeAutomationRuntimeSettings(pluginScheduleSettings).enabled;
  const reconciling = useRef(new Set<string>());

  useEffect(() => {
    const bridge = detectDesktopBridge();
    if (bridge.kind === 'browser' || !bridge.capabilities.backgroundTasks) {
      return;
    }
    for (const automation of automations) {
      if (reconciling.current.has(automation.id)) continue;
      const signature = automationNativeSignature(automation);
      const needsSchedule =
        automationPollingEnabled &&
        automation.status === 'active' &&
        (!automation.nativeTaskId ||
          automation.nativeTaskSignature !== signature);
      const needsCancel =
        (!automationPollingEnabled || automation.status !== 'active') &&
        Boolean(automation.nativeTaskId);
      if (!needsSchedule && !needsCancel) continue;

      reconciling.current.add(automation.id);
      void (async () => {
        try {
          if (automation.nativeTaskId) {
            await cancelAutomationNativeTask(automation);
          }
          if (!automationPollingEnabled || automation.status !== 'active') {
            updateAutomation(automation.id, {
              nativeTaskId: undefined,
              nativeTaskSignature: undefined,
              nativeTaskError: undefined,
            });
            return;
          }
          const receipt = await scheduleAutomationNatively(automation);
          if (!receipt) {
            updateAutomation(automation.id, {
              nativeTaskId: undefined,
              nativeTaskSignature: undefined,
              nativeTaskError: undefined,
            });
            return;
          }
          updateAutomation(automation.id, {
            nativeTaskId: receipt.taskId,
            nativeTaskSignature: signature,
            nativeTaskError: undefined,
          });
          recordRuntimeLog(
            'INFO',
            'automation',
            'Automation scheduled by desktop host',
            { automationId: automation.id, taskId: receipt.taskId },
          );
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          updateAutomation(automation.id, {
            nativeTaskId: undefined,
            nativeTaskSignature: signature,
            nativeTaskError: message,
          });
          recordRuntimeLog(
            'ERROR',
            'automation',
            'Desktop automation scheduling failed',
            { automationId: automation.id, error: message },
          );
        } finally {
          reconciling.current.delete(automation.id);
        }
      })();
    }
  }, [automationPollingEnabled, automations, updateAutomation]);

  return null;
}
