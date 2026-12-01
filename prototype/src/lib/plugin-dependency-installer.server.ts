import { spawn } from 'node:child_process';
import { findPluginExecutable } from './plugin-executable.server';

export type PluginDependencyInstallPlan = {
  pluginId: string;
  platform: NodeJS.Platform;
  packageManager?: string;
  command?: string[];
  displayCommand?: string;
  autoInstall: boolean;
  reason: string;
};

async function firstAvailable(commands: string[]) {
  for (const command of commands) {
    const path = await findPluginExecutable(command);
    if (path) return { command, path };
  }
  return undefined;
}

export async function createPluginDependencyInstallPlan(
  pluginId: string,
): Promise<PluginDependencyInstallPlan | undefined> {
  if (pluginId !== 'video-processing') return undefined;
  if (process.platform === 'darwin') {
    const brew = await findPluginExecutable('brew');
    if (brew) {
      return {
        pluginId,
        platform: process.platform,
        packageManager: 'Homebrew',
        command: [brew, 'install', 'ffmpeg'],
        displayCommand: 'brew install ffmpeg',
        autoInstall: true,
        reason: '将在运行 Next 服务的本机安装 FFmpeg/FFprobe。',
      };
    }
    return {
      pluginId,
      platform: process.platform,
      packageManager: 'Homebrew',
      displayCommand: 'brew install ffmpeg',
      autoInstall: false,
      reason: '未找到 Homebrew，请先安装 Homebrew 后执行命令。',
    };
  }
  if (process.platform === 'win32') {
    const manager = await firstAvailable(['winget', 'choco', 'scoop']);
    if (manager) {
      const command =
        manager.command === 'winget'
          ? [manager.path, 'install', '--id', 'Gyan.FFmpeg', '-e']
          : manager.command === 'choco'
            ? [manager.path, 'install', 'ffmpeg', '-y']
            : [manager.path, 'install', 'ffmpeg'];
      return {
        pluginId,
        platform: process.platform,
        packageManager: manager.command,
        command,
        displayCommand: command.slice(1).join(' '),
        autoInstall: true,
        reason: `将使用 ${manager.command} 安装 FFmpeg。`,
      };
    }
  }
  const manager = await firstAvailable(['apt-get', 'dnf', 'pacman']);
  if (manager) {
    const command =
      manager.command === 'apt-get'
        ? ['sudo', 'apt-get', 'install', '-y', 'ffmpeg']
        : manager.command === 'dnf'
          ? ['sudo', 'dnf', 'install', '-y', 'ffmpeg']
          : ['sudo', 'pacman', '-S', '--noconfirm', 'ffmpeg'];
    return {
      pluginId,
      platform: process.platform,
      packageManager: manager.command,
      displayCommand: command.join(' '),
      autoInstall: false,
      reason: '该安装命令需要管理员权限，请在终端中手动执行。',
    };
  }
  return {
    pluginId,
    platform: process.platform,
    displayCommand: '请安装 FFmpeg 并确保 ffmpeg/ffprobe 位于 PATH',
    autoInstall: false,
    reason: '未识别到支持的包管理器，请手动安装。',
  };
}

export async function runPluginDependencyInstall(
  plan: PluginDependencyInstallPlan,
) {
  if (!plan.autoInstall || !plan.command?.length) {
    throw new Error(plan.reason);
  }
  const [command, ...args] = plan.command;
  return new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(command, args, {
      windowsHide: true,
      env: process.env,
    });
    let stdout = '';
    let stderr = '';
    const timeout = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('Dependency installation timed out after 15 minutes'));
    }, 15 * 60_000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout = `${stdout}${chunk}`.slice(-512 * 1024);
    });
    child.stderr.on('data', (chunk: string) => {
      stderr = `${stderr}${chunk}`.slice(-512 * 1024);
    });
    child.on('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on('exit', (code) => {
      clearTimeout(timeout);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(stderr.trim() || `Installer exited with ${code}`));
    });
  });
}
