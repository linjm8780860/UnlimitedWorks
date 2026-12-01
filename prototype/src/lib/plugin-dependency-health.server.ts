import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import {
  PLUGIN_DEPENDENCY_REQUIREMENTS,
  type PluginDependencyCheck,
  type PluginDependencyStatus,
} from '@/features/plugins/plugin-dependencies';
import { findPluginExecutable } from './plugin-executable.server';

const execFileAsync = promisify(execFile);

async function dependencyCheck(input: {
  id: string;
  label: string;
  command: string;
  required: boolean;
  versionArgs?: string[];
}): Promise<PluginDependencyCheck> {
  const executable = await findPluginExecutable(input.command);
  if (!executable) {
    return {
      id: input.id,
      label: input.label,
      required: input.required,
      available: false,
      error: `PATH 中未找到 ${input.command}`,
    };
  }
  let version: string | undefined;
  let error: string | undefined;
  if (input.versionArgs?.length) {
    try {
      const result = await execFileAsync(executable, input.versionArgs, {
        timeout: 2_000,
        maxBuffer: 64 * 1024,
        windowsHide: true,
      });
      version = `${result.stdout}\n${result.stderr}`
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }
  }
  return {
    id: input.id,
    label: input.label,
    required: input.required,
    available: true,
    path: executable,
    ...(version ? { version } : {}),
    ...(error ? { error } : {}),
  };
}

export async function checkPluginDependencyStatus(
  pluginId: string,
): Promise<PluginDependencyStatus | undefined> {
  const requirements = PLUGIN_DEPENDENCY_REQUIREMENTS[pluginId];
  if (!requirements) return undefined;
  const checks = await Promise.all(requirements.map(dependencyCheck));
  const missing = checks.filter(
    (check) => check.required && !check.available,
  );
  return {
    pluginId,
    state:
      missing.length > 0
        ? 'missing'
        : checks.some((check) => check.error)
          ? 'error'
          : 'ready',
    checks,
    checkedAt: Date.now(),
  };
}
