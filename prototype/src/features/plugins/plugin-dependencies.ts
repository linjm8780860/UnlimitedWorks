export type PluginDependencyRequirement = {
  id: string;
  label: string;
  command: string;
  required: boolean;
  versionArgs?: string[];
};

export const PLUGIN_DEPENDENCY_REQUIREMENTS: Record<
  string,
  PluginDependencyRequirement[]
> = {
  'video-processing': [
    {
      id: 'ffmpeg',
      label: 'FFmpeg',
      command: 'ffmpeg',
      required: true,
      versionArgs: ['-version'],
    },
    {
      id: 'ffprobe',
      label: 'FFprobe',
      command: 'ffprobe',
      required: true,
      versionArgs: ['-version'],
    },
  ],
};

export type PluginDependencyCheck = {
  id: string;
  label: string;
  required: boolean;
  available: boolean;
  path?: string;
  version?: string;
  error?: string;
};

export type PluginDependencyStatus = {
  pluginId: string;
  state: 'checking' | 'ready' | 'missing' | 'error';
  checks: PluginDependencyCheck[];
  checkedAt: number;
  error?: string;
};
