'use client';

import { usePluginsStore } from './plugins-store';
import { getPluginSettingsSnapshot } from './plugin-settings-store';

export type AgentLoopPolicy = {
  maxToolRounds: number;
  maxConsecutiveToolFailures: number;
};

const DEFAULT_POLICY: AgentLoopPolicy = {
  maxToolRounds: 4,
  maxConsecutiveToolFailures: 2,
};

export function getAgentLoopPolicy(): AgentLoopPolicy {
  const plugin = usePluginsStore
    .getState()
    .plugins.find((item) => item.id === 'agent-loop' && item.enabled);
  if (!plugin) return DEFAULT_POLICY;
  const settings = getPluginSettingsSnapshot(plugin);
  const rounds =
    typeof settings.maxToolRounds === 'number'
      ? Math.max(1, Math.min(12, Math.floor(settings.maxToolRounds)))
      : DEFAULT_POLICY.maxToolRounds;
  const failures =
    typeof settings.maxConsecutiveToolFailures === 'number'
      ? Math.max(
          1,
          Math.min(6, Math.floor(settings.maxConsecutiveToolFailures)),
        )
      : DEFAULT_POLICY.maxConsecutiveToolFailures;
  return {
    maxToolRounds: rounds,
    maxConsecutiveToolFailures: failures,
  };
}
