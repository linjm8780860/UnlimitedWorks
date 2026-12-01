import type { LoadedSkillDirectory } from './skill-directory-loader';
import { parseSkillMarkdown } from './skill-markdown';
import { readZipEntry, readZipEntries } from '@/lib/zip-archive';

function asText(bytes: Uint8Array) {
  return new TextDecoder().decode(bytes);
}

export async function loadSkillZip(
  file: File,
): Promise<LoadedSkillDirectory> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const entries = readZipEntries(bytes).filter(
    (entry) => !entry.name.endsWith('/'),
  );
  const main = entries.find((entry) =>
    /(^|\/)(skill|SKILL)\.md$/i.test(entry.name),
  );
  if (!main) throw new Error('ZIP 中缺少 skill.md / SKILL.md');
  const rootName = main.name.includes('/')
    ? main.name.split('/')[0]
    : file.name.replace(/\.zip$/i, '');
  const parsed = parseSkillMarkdown(
    asText(await readZipEntry(bytes, main)),
    rootName,
  );
  const resources: LoadedSkillDirectory['resourceContents'] = [];
  for (const entry of entries) {
    if (entry === main) continue;
    const path = entry.name.startsWith(`${rootName}/`)
      ? entry.name.slice(rootName.length + 1)
      : entry.name;
    if (!path || path === main.name) continue;
    const content = await readZipEntry(bytes, entry);
    const textLike =
      /\.(md|txt|json|yaml|yml|js|mjs|cjs|ts|tsx|css|html|xml|csv)$/i.test(
        path,
      );
    resources.push({
      path,
      size: entry.uncompressedSize,
      ...(textLike && content.byteLength <= 512 * 1024
        ? { text: asText(content) }
        : {}),
    });
  }
  return {
    ...parsed,
    resources: resources.map(({ path, size }) => ({ path, size })),
    resourceContents: resources,
  };
}
