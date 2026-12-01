import type {
  Plugin,
  PluginComponentDescriptor,
  PluginUsage,
} from '@/lib/types';
import {
  builtinPluginCapabilities,
  builtinPluginSettings,
  builtinPluginTools,
} from './plugin-builtins';
import { PLUGIN_DEPENDENCY_REQUIREMENTS } from './plugin-dependencies';

type CatalogPlugin = {
  id: string;
  name: string;
  version: string;
  description: string;
  tags: readonly string[];
};

const capabilityLabels = {
  network: '联网',
  filesystem: '文件系统',
  canvas: '画布',
  clipboard: '剪贴板',
  terminal: '终端',
} as const;

export function pluginComponents(plugin: Plugin): PluginComponentDescriptor[] {
  if (plugin.components?.length) return plugin.components;
  const components: PluginComponentDescriptor[] = [];
  for (const capability of plugin.capabilities ?? []) {
    components.push({
      id: `capability:${capability}`,
      label: `${capabilityLabels[capability]}能力`,
      description: `通过宿主 RPC 使用${capabilityLabels[capability]}权限。`,
      defaultEnabled: true,
    });
  }
  for (const tool of plugin.tools ?? []) {
    components.push({
      id: `tool:${tool.name}`,
      label: tool.name,
      description: tool.description,
      defaultEnabled: true,
    });
  }
  return components.length
    ? components
    : [
        {
          id: 'runtime',
          label: '运行能力',
          description: '随包运行能力，由 Unlimited Works Host 加载。',
          defaultEnabled: true,
        },
      ];
}

export function pluginUsage(plugin: Plugin): PluginUsage {
  if (plugin.usage) return plugin.usage;
  if (plugin.tools?.length) {
    return {
      summary: '通过 Agent 对话或手动工具运行器调用该插件声明的工具。',
      steps: [
        '启用插件并授予声明的全部能力。',
        '在 Agent 对话中描述任务，或在插件详情中运行指定工具。',
        '检查工具返回值并继续后续工作。',
      ],
      examples: plugin.tools
        .slice(0, 2)
        .map((tool) => `${tool.name}：${tool.description}`),
    };
  }
  return {
    summary: plugin.description || '暂无插件用法说明。',
    steps: ['安装或启用插件后，按功能标签在对应工作流中使用。'],
  };
}

export function catalogPluginAsDefinition(
  plugin: CatalogPlugin,
): Plugin {
  const tools = builtinPluginTools(plugin.id);
  const dependencies = PLUGIN_DEPENDENCY_REQUIREMENTS[plugin.id] ?? [];
  return {
    ...plugin,
    tags: [...plugin.tags],
    enabled: false,
    installedAt: 0,
    tools,
    capabilities: builtinPluginCapabilities(plugin.id),
    settings: builtinPluginSettings(plugin.id),
    components: [
      ...dependencies.map((dependency) => ({
        id: `dependency:${dependency.id}`,
        label: dependency.label,
        description: `本机命令依赖：${dependency.command}`,
        defaultEnabled: true,
      })),
      ...(plugin.id === 'agent-team'
        ? [
            {
              id: 'ui-agent-team',
              label: '团队面板',
              description: '会话头成员与共享任务浮层。',
              defaultEnabled: true,
            },
          ]
        : []),
      ...tools.map((tool) => ({
        id: `tool:${tool.name}`,
        label: tool.name,
        description: tool.description,
        defaultEnabled: true,
      })),
    ],
    usage: {
      summary: plugin.description,
      steps: ['点击“重新安装”初始化随包运行能力。'],
    },
  };
}
