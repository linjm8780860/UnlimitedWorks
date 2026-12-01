'use client';

import { useEffect, useRef } from 'react';
import { usePluginOperationsStore } from '@/features/plugins/plugin-operations-store';

export function PluginOperationsRuntime() {
  const reconciled = useRef(false);
  useEffect(() => {
    if (reconciled.current) return;
    reconciled.current = true;
    const hydrate = () => {
      const count = usePluginOperationsStore
        .getState()
        .reconcileInterrupted();
      if (count > 0) {
        console.warn(`Recovered ${count} interrupted plugin operations.`);
      }
    };
    if (usePluginOperationsStore.persist.hasHydrated()) {
      hydrate();
      return;
    }
    return usePluginOperationsStore.persist.onFinishHydration(hydrate);
  }, []);
  return null;
}
