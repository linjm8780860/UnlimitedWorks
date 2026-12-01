import type {
  PluginCapability,
  PluginSettingDescriptor,
  PluginToolDescriptor,
} from '@/lib/types';
import {
  compilePluginProgram,
  inspectPluginProgram,
  type PluginProgram,
} from './plugin-runtime';

export type PluginManifest = {
  id: string;
  name: string;
  version: string;
  description: string;
  tags: string[];
  capabilities: PluginCapability[];
  settings: PluginSettingDescriptor[];
};

export type PluginValidationReport = {
  manifest: PluginManifest;
  tools: PluginToolDescriptor[];
  program: PluginProgram;
};

const CAPABILITIES = new Set<PluginCapability>([
  'network',
  'filesystem',
  'canvas',
  'clipboard',
  'terminal',
]);

function stringValue(value: unknown, field: string) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`插件声明字段 ${field} 必须是非空字符串`);
  }
  return value.trim();
}

function stringArray(value: unknown, field: string) {
  if (value === undefined) return [];
  if (
    !Array.isArray(value) ||
    value.some((item) => typeof item !== 'string' || !item.trim())
  ) {
    throw new Error(`插件声明字段 ${field} 必须是字符串数组`);
  }
  return Array.from(
    new Set(value.map((item) => (item as string).trim())),
  );
}

function pluginSettings(value: unknown): PluginSettingDescriptor[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 50) {
    throw new Error('插件声明字段 settings 必须是最多 50 项的数组');
  }
  const ids = new Set<string>();
  return value.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`插件设置第 ${index + 1} 项必须是对象`);
    }
    const source = item as Record<string, unknown>;
    const id = stringValue(source.id, `settings[${index}].id`);
    if (!/^[a-zA-Z][a-zA-Z0-9._-]{0,63}$/.test(id)) {
      throw new Error(`插件设置 ID 无效：${id}`);
    }
    if (ids.has(id)) throw new Error(`插件设置 ID 重复：${id}`);
    ids.add(id);
    const defaultKind =
      typeof source.defaultValue === 'boolean'
        ? 'boolean'
        : typeof source.defaultValue === 'number'
          ? 'number'
          : 'text';
    const kind = source.kind ?? defaultKind;
    if (!['boolean', 'number', 'text', 'select'].includes(String(kind))) {
      throw new Error(`插件设置 ${id} 的 kind 无效`);
    }
    if (
      source.defaultValue !== undefined &&
      !['string', 'number', 'boolean'].includes(typeof source.defaultValue)
    ) {
      throw new Error(`插件设置 ${id} 的 defaultValue 必须是字符串、数字或布尔值`);
    }
    const options =
      source.options === undefined
        ? undefined
        : Array.isArray(source.options)
          ? source.options.map((option, optionIndex) => {
              if (
                !option ||
                typeof option !== 'object' ||
                Array.isArray(option)
              ) {
                throw new Error(
                  `插件设置 ${id} 的 options[${optionIndex}] 必须是对象`,
                );
              }
              const record = option as Record<string, unknown>;
              return {
                value: stringValue(
                  record.value,
                  `settings.${id}.options[${optionIndex}].value`,
                ),
                label: stringValue(
                  record.label,
                  `settings.${id}.options[${optionIndex}].label`,
                ),
              };
            })
          : (() => {
              throw new Error(`插件设置 ${id} 的 options 必须是数组`);
            })();
    if (kind === 'select' && (!options || options.length === 0)) {
      throw new Error(`插件 select 设置 ${id} 必须提供 options`);
    }
    return {
      id,
      label: stringValue(source.label, `settings[${index}].label`),
      ...(typeof source.description === 'string' && source.description.trim()
        ? { description: source.description.trim() }
        : {}),
      ...(typeof source.group === 'string' && source.group.trim()
        ? { group: source.group.trim() }
        : {}),
      kind: kind as PluginSettingDescriptor['kind'],
      defaultValue:
        source.defaultValue === undefined
          ? kind === 'boolean'
            ? false
            : kind === 'number'
              ? 0
              : ''
          : (source.defaultValue as string | number | boolean),
      ...(options ? { options } : {}),
    };
  });
}

export function parsePluginManifest(value: string): PluginManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('插件声明必须是有效 JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('插件声明必须是 JSON 对象');
  }
  const source = parsed as Record<string, unknown>;
  const id = stringValue(source.id, 'id');
  if (!/^[a-z][a-z0-9._-]{0,63}$/.test(id)) {
    throw new Error(
      '插件 ID 必须以小写字母开头，仅允许小写字母、数字、点、下划线和连字符',
    );
  }
  const version = stringValue(source.version, 'version');
  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error('插件 version 必须使用 semver，例如 0.1.0');
  }
  const rawCapabilities = stringArray(
    source.capabilities,
    'capabilities',
  );
  const capabilities = rawCapabilities.map((capability) => {
    if (!CAPABILITIES.has(capability as PluginCapability)) {
      throw new Error(`未知插件能力：${capability}`);
    }
    return capability as PluginCapability;
  });
  return {
    id,
    name: stringValue(source.name, 'name'),
    version,
    description: stringValue(source.description, 'description'),
    tags: stringArray(source.tags, 'tags'),
    capabilities,
    settings: pluginSettings(source.settings),
  };
}

export async function validatePluginDraft(input: {
  source: string;
  manifest: string;
}): Promise<PluginValidationReport> {
  const manifest = parsePluginManifest(input.manifest);
  const program = await compilePluginProgram(input.source);
  const tools = await inspectPluginProgram(
    program,
    manifest.capabilities,
  );
  if (tools.length === 0) {
    throw new Error('插件 describe() 至少需要声明一个工具');
  }
  return { manifest, tools, program };
}
