'use client';

import { useEffect, useRef } from 'react';
import { usePluginDependencyStore } from '@/features/plugins/plugin-dependency-store';

export function PluginDependencyRuntime() {
  const refreshed = useRef(false);
  const refresh = usePluginDependencyStore((state) => state.refresh);
  useEffect(() => {
    if (refreshed.current) return;
    refreshed.current = true;
    void refresh();
  }, [refresh]);
  return null;
}
