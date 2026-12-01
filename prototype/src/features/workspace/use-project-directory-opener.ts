'use client';

import { useCallback } from 'react';
import { useShellStore } from '@/features/app-shell/shell-store';
import {
  detectDesktopBridge,
  selectDesktopPath,
} from '@/platform/desktop-bridge';
import {
  findProjectByDirectoryHandle,
  storeProjectDirectoryHandle,
} from './project-file-repository';
import { useWorkspaceStore } from './workspace-store';

export function useProjectDirectoryOpener() {
  const addProject = useWorkspaceStore((state) => state.addProject);
  const updateProject = useWorkspaceStore((state) => state.updateProject);
  const pushToast = useShellStore((state) => state.pushToast);

  return useCallback(async () => {
    const bridge = detectDesktopBridge();
    if (
      bridge.kind !== 'browser' &&
      bridge.capabilities.nativeDialogs &&
      bridge.capabilities.nativeFileSystem
    ) {
      try {
        const selection = await selectDesktopPath(
          'directory',
          '打开 Unlimited Works 项目文件夹',
        );
        if (selection.canceled || !selection.path) return null;
        const name =
          selection.path.split(/[\\/]/).filter(Boolean).pop() ??
          'Unlimited Works 项目';
        const normalizedPath = selection.path.replace(/[\\/]+$/, '');
        const existing = useWorkspaceStore
          .getState()
          .projects.find(
            (project) =>
              project.path.replace(/[\\/]+$/, '') === normalizedPath,
          );
        if (existing) {
          updateProject(existing.id, {});
          pushToast(`已打开文件夹「${existing.name}」`, 'success');
          return existing;
        }
        const project = addProject(name, selection.path);
        pushToast(`已打开文件夹「${name}」`, 'success');
        return project;
      } catch (error) {
        pushToast(
          error instanceof Error ? error.message : String(error),
          'error',
          '打开文件夹失败',
        );
        return null;
      }
    }

    const picker = (
      window as Window & {
        showDirectoryPicker?: (options?: {
          mode?: 'read' | 'readwrite';
        }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;
    if (!picker) {
      pushToast(
        '当前浏览器不支持目录选择，请使用支持 File System Access 的浏览器或桌面宿主。',
        'error',
        '打开文件夹失败',
      );
      return null;
    }
    try {
      const handle = await picker({ mode: 'readwrite' });
      const existing = await findProjectByDirectoryHandle(handle);
      if (existing) {
        updateProject(existing.id, {});
        pushToast(`已打开文件夹「${existing.name}」`, 'success');
        return existing;
      }
      const project = addProject(handle.name, handle.name);
      await storeProjectDirectoryHandle(project.id, handle);
      pushToast(`已打开文件夹「${project.name}」`, 'success');
      return project;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return null;
      }
      pushToast(
        error instanceof Error ? error.message : String(error),
        'error',
        '打开文件夹失败',
      );
      return null;
    }
  }, [addProject, pushToast, updateProject]);
}
