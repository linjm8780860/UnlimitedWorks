import { parseSkillMarkdown } from './skill-markdown';
import {
  joinDesktopPath,
  listDesktopDirectory,
  readDesktopBinaryFile,
  readDesktopTextFile,
} from '@/platform/desktop-bridge';

export type LoadedSkillDirectory = {
  name: string;
  description: string;
  whenToUse: string;
  content: string;
  category: string;
  slash: boolean;
  implicit: boolean;
  resources: Array<{ path: string; size: number }>;
  resourceContents: Array<{
    path: string;
    size: number;
    text?: string;
    dataUrl?: string;
  }>;
};

type DirectoryIterable = FileSystemDirectoryHandle & {
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
};

async function collectResources(
  directory: FileSystemDirectoryHandle,
  prefix = '',
  depth = 0,
  resources: LoadedSkillDirectory['resourceContents'] = [],
) {
  if (depth > 6) return resources;
  const entries = (directory as DirectoryIterable).entries();
  for await (const [name, entry] of entries) {
    const path = prefix ? `${prefix}/${name}` : name;
    if (entry.kind === 'directory') {
      await collectResources(
        entry as FileSystemDirectoryHandle,
        path,
        depth + 1,
        resources,
      );
      continue;
    }
    if (/^(skill|SKILL)\.md$/.test(name)) continue;
    const file = await (entry as FileSystemFileHandle).getFile();
    const textLike =
      file.type.startsWith('text/') ||
      /\.(md|txt|json|yaml|yml|js|mjs|cjs|ts|tsx|css|html|xml|csv)$/i.test(
        name,
      );
    if (textLike && file.size <= 512 * 1024) {
      resources.push({ path, size: file.size, text: await file.text() });
    } else if (file.size <= 2 * 1024 * 1024) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      resources.push({
        path,
        size: file.size,
        dataUrl: `data:${file.type || 'application/octet-stream'};base64,${btoa(binary)}`,
      });
    } else {
      resources.push({ path, size: file.size });
    }
  }
  return resources;
}

export async function loadSkillDirectory(
  directory: FileSystemDirectoryHandle,
): Promise<LoadedSkillDirectory> {
  const entries = (directory as DirectoryIterable).entries();
  let skillFile: FileSystemFileHandle | null = null;
  for await (const [name, entry] of entries) {
    if (entry.kind === 'file' && /^(skill|SKILL)\.md$/.test(name)) {
      skillFile = entry as FileSystemFileHandle;
      break;
    }
  }
  if (!skillFile) {
    throw new Error('技能目录必须包含 SKILL.md 或 skill.md。');
  }
  const content = await (await skillFile.getFile()).text();
  const baseName = directory.name
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/^-+|-+$/g, '');
  const parsed = parseSkillMarkdown(content, baseName);
  const name = parsed.name;
  if (!name) throw new Error('技能目录名不符合技能命名要求。');
  const resourceContents = await collectResources(directory);
  return {
    name,
    description: parsed.description,
    whenToUse: parsed.whenToUse,
    content: parsed.content,
    category: parsed.category,
    slash: parsed.slash,
    implicit: parsed.implicit,
    resources: resourceContents.map(({ path, size }) => ({ path, size })),
    resourceContents,
  };
}

const desktopTextLike =
  /\.(md|txt|json|yaml|yml|js|mjs|cjs|ts|tsx|css|html|xml|csv)$/i;

async function collectDesktopResources(
  directoryPath: string,
  prefix = '',
  depth = 0,
  resources: LoadedSkillDirectory['resourceContents'] = [],
) {
  if (depth > 6) return resources;
  const entries = await listDesktopDirectory(directoryPath);
  for (const entry of entries) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === 'directory') {
      await collectDesktopResources(
        joinDesktopPath(directoryPath, entry.name),
        path,
        depth + 1,
        resources,
      );
      continue;
    }
    if (/^(skill|SKILL)\.md$/.test(entry.name)) continue;
    const size = entry.size ?? 0;
    if (desktopTextLike.test(entry.name) && size <= 512 * 1024) {
      const file = await readDesktopTextFile(
        joinDesktopPath(directoryPath, entry.name),
      );
      resources.push({
        path,
        size: file.size ?? size,
        text: file.content ?? '',
      });
      continue;
    }
    if (size <= 2 * 1024 * 1024) {
      const file = await readDesktopBinaryFile(
        joinDesktopPath(directoryPath, entry.name),
      );
      if (file.exists && file.dataUrl) {
        resources.push({
          path,
          size: file.size ?? size,
          dataUrl: file.dataUrl,
        });
        continue;
      }
    }
    resources.push({ path, size });
  }
  return resources;
}

export async function loadDesktopSkillDirectory(
  directoryPath: string,
): Promise<LoadedSkillDirectory> {
  const normalizedPath = directoryPath.trim();
  if (!normalizedPath) throw new Error('技能目录路径不能为空。');
  const entries = await listDesktopDirectory(normalizedPath);
  const skillEntry = entries.find(
    (entry) =>
      entry.kind === 'file' && /^(skill|SKILL)\.md$/.test(entry.name),
  );
  if (!skillEntry) {
    throw new Error('技能目录必须包含 SKILL.md 或 skill.md。');
  }
  const skillFile = await readDesktopTextFile(
    joinDesktopPath(normalizedPath, skillEntry.name),
  );
  if (!skillFile.exists || skillFile.content === undefined) {
    throw new Error('无法读取技能 SKILL.md。');
  }
  const directoryName =
    normalizedPath.split(/[\\/]/).filter(Boolean).pop() ?? '';
  const baseName = directoryName
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/^-+|-+$/g, '');
  const parsed = parseSkillMarkdown(skillFile.content, baseName);
  if (!parsed.name) throw new Error('技能目录名不符合技能命名要求。');
  const resourceContents = await collectDesktopResources(normalizedPath);
  return {
    name: parsed.name,
    description: parsed.description,
    whenToUse: parsed.whenToUse,
    content: parsed.content,
    category: parsed.category,
    slash: parsed.slash,
    implicit: parsed.implicit,
    resources: resourceContents.map(({ path, size }) => ({ path, size })),
    resourceContents,
  };
}
