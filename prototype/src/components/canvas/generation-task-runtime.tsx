'use client';

import { useEffect, useRef } from 'react';
import { useGenerationTaskStore } from '@/features/canvas/generation-task-store';
import { useShellStore } from '@/features/app-shell/shell-store';
import { recordRuntimeLog } from '@/features/settings/runtime-log-store';

export function GenerationTaskRuntime() {
  const reconcileInterruptedTasks = useGenerationTaskStore(
    (state) => state.reconcileInterruptedTasks,
  );
  const pushToast = useShellStore((state) => state.pushToast);
  const reconciledRef = useRef(false);

  useEffect(() => {
    if (reconciledRef.current) return;
    reconciledRef.current = true;
    const count = reconcileInterruptedTasks();
    if (count === 0) return;
    recordRuntimeLog(
      'WARN',
      'generation-task-runtime',
      'Reconciled interrupted generation tasks',
      { count },
    );
    pushToast(
      `已标记 ${count} 个中断的生成任务，可在任务列表中重试。`,
      'default',
      '任务恢复',
    );
  }, [pushToast, reconcileInterruptedTasks]);

  return null;
}
