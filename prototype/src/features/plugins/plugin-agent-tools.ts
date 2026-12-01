import type { ChatToolDefinition } from '@/lib/api';
import type { Plugin, PluginCapability } from '@/lib/types';
import { invokePluginTool, type PluginHostBridge } from './plugin-runtime';
import { getMissingPluginCapabilities } from './plugin-permissions-store';
import { isPluginComponentEnabled } from './plugin-components-store';
import { getPluginSettingsSnapshot } from './plugin-settings-store';
import {
  hasBuiltinPluginTools,
  isBuiltinPluginRuntimeEnabled,
  invokeBuiltinPluginTool,
} from './plugin-builtins';

export type PluginAgentToolBinding = {
  callName: string;
  plugin: Plugin;
  toolName: string;
  definition: ChatToolDefinition;
};

function safeToolSegment(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
}

export function buildPluginAgentTools(
  plugins: Plugin[],
  grants: Record<string, PluginCapability[]> = {},
) {
  return plugins
    .filter((plugin) => {
      if (
        !plugin.enabled ||
        (!plugin.source && !hasBuiltinPluginTools(plugin.id)) ||
        !plugin.tools?.length ||
        !isBuiltinPluginRuntimeEnabled(
          plugin.id,
          getPluginSettingsSnapshot(plugin),
        )
      ) {
        return false;
      }
      const granted = new Set(grants[plugin.id] ?? []);
      return (plugin.capabilities ?? []).every((capability) =>
        granted.has(capability),
      );
    })
    .flatMap((plugin) =>
      (plugin.tools ?? [])
        .filter((tool) =>
          isPluginComponentEnabled(plugin.id, {
            id: `tool:${tool.name}`,
            label: tool.name,
            defaultEnabled: true,
          }),
        )
        .map((tool) => {
        const callName = `plugin_${safeToolSegment(plugin.id)}_${safeToolSegment(tool.name)}`;
        return {
          callName,
          plugin,
          toolName: tool.name,
          definition: {
            type: 'function',
            function: {
              name: callName,
              description: `[Plugin: ${plugin.name}] ${tool.description}`,
              parameters:
                tool.inputSchema ?? {
                  type: 'object',
                  additionalProperties: true,
                },
            },
          },
        } satisfies PluginAgentToolBinding;
      }),
    );
}

export async function invokePluginAgentTool(
  binding: PluginAgentToolBinding,
  args: unknown,
  host?: PluginHostBridge,
) {
  const missing = getMissingPluginCapabilities(binding.plugin);
  if (missing.length > 0) {
    throw new Error(
      `Plugin ${binding.plugin.name} is missing capabilities: ${missing.join(', ')}`,
    );
  }
  if (!binding.plugin.source) {
    return invokeBuiltinPluginTool(
      binding.plugin.id,
      binding.toolName,
      args,
      getPluginSettingsSnapshot(binding.plugin),
    );
  }
  return invokePluginTool(
    binding.plugin.source,
    binding.toolName,
    args,
    {
      pluginId: binding.plugin.id,
      capabilities: binding.plugin.capabilities,
      host,
      settings: getPluginSettingsSnapshot(binding.plugin),
    },
  );
}
