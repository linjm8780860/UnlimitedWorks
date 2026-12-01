import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(import.meta.dirname, '..');
const sourcePath = path.join(
  root,
  'reference/compiled-frontend/assets/index-DCG6pvV7.js',
);
const outputPath = path.join(root, 'src/data/builtin-skills.json');

function balancedArray(source, marker) {
  const start = source.indexOf(marker);
  if (start < 0) throw new Error(`Reference marker not found: ${marker}`);

  let index = start + marker.length - 1;
  let depth = 0;
  let state = 'code';
  for (; index < source.length; index += 1) {
    const current = source[index];
    const next = source[index + 1];
    if (state === 'code') {
      if (current === '"' || current === "'" || current === '`') {
        state = current;
      } else if (current === '/' && next === '/') {
        state = 'line';
        index += 1;
      } else if (current === '/' && next === '*') {
        state = 'block';
        index += 1;
      } else if (current === '[') {
        depth += 1;
      } else if (current === ']') {
        depth -= 1;
        if (depth === 0) return source.slice(start, index + 1);
      }
    } else if (state === '"' || state === "'") {
      if (current === '\\') index += 1;
      else if (current === state) state = 'code';
    } else if (state === '`') {
      if (current === '\\') index += 1;
      else if (current === '`') state = 'code';
    } else if (state === 'line' && current === '\n') {
      state = 'code';
    } else if (state === 'block' && current === '*' && next === '/') {
      state = 'code';
      index += 1;
    }
  }
  throw new Error('Reference built-in skill array is not balanced.');
}

function scalarBlock(frontMatter, key, indent = 0) {
  const lines = frontMatter.split('\n');
  const prefix = ' '.repeat(indent);
  const start = lines.findIndex((line) =>
    line.startsWith(`${prefix}${key}:`),
  );
  if (start < 0) return '';

  const first = lines[start].slice(prefix.length + key.length + 1).trim();
  const values = first ? [first] : [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.trim()) {
      values.push('');
      continue;
    }
    const leading = line.match(/^\s*/)?.[0].length ?? 0;
    if (leading <= indent) break;
    values.push(line.trim());
  }
  return values
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2');
}

function booleanValue(value, fallback) {
  if (!value) return fallback;
  return !['false', '0', 'no', 'off'].includes(value.toLowerCase());
}

function parseSkill(entry) {
  const normalized = entry.content.replace(/\r\n?/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const frontMatter = match?.[1] ?? '';
  const content = (match?.[2] ?? normalized).trim();
  const name = scalarBlock(frontMatter, 'name') || entry.name;
  const description =
    scalarBlock(frontMatter, 'description') ||
    content
      .split('\n')
      .find((line) => line.trim() && !line.startsWith('#'))
      ?.trim()
      .slice(0, 240) ||
    '技能';
  const category = scalarBlock(frontMatter, 'uw-category', 2) || 'general';
  const userVisible = booleanValue(
    scalarBlock(frontMatter, 'uw-user-visible', 2),
    true,
  );
  const internal = booleanValue(
    scalarBlock(frontMatter, 'uw-internal', 2),
    false,
  );
  const slash = booleanValue(
    scalarBlock(frontMatter, 'uw-user-invocable', 2),
    true,
  );
  const requiresProject =
    entry.requiresProject === true ||
    booleanValue(
      scalarBlock(frontMatter, 'uw-requiresProject', 2),
      false,
    );
  const resourceStorage = String(
    entry.resourceStorage ||
      scalarBlock(frontMatter, 'uw-resourceStorage', 2) ||
      'filesystem',
  );
  const resources = Array.isArray(entry.resources)
    ? entry.resources
        .filter(
          (resource) =>
            resource &&
            typeof resource.path === 'string' &&
            typeof resource.content === 'string',
        )
        .map((resource) => ({
          path: resource.path,
          size: Buffer.byteLength(resource.content),
          text: resource.content,
        }))
    : [];

  return {
    id: name,
    name,
    displayName:
      scalarBlock(frontMatter, 'uw-display-name', 2) || undefined,
    description,
    whenToUse: scalarBlock(frontMatter, 'when_to_use'),
    category,
    content,
    slash,
    implicit: userVisible && !internal,
    userVisible,
    internal,
    requiresProject,
    resourceStorage,
    resources,
    source: 'built-in',
    enabled: true,
  };
}

const source = await readFile(sourcePath, 'utf8');
const arraySource = balancedArray(source, 'DKt=[');
const context = {};
vm.createContext(context);
vm.runInContext(`DKt=${arraySource}`, context, { timeout: 5_000 });
const entries = Array.isArray(context.DKt) ? context.DKt : [];
const skills = entries
  .filter((entry) => entry && entry.devOnly !== true)
  .map(parseSkill);
const visible = skills.filter((skill) => skill.userVisible);

if (entries.length !== 79 || skills.length !== 74 || visible.length !== 73) {
  throw new Error(
    `Unexpected reference skill counts: entries=${entries.length}, public=${skills.length}, visible=${visible.length}.`,
  );
}

await mkdir(path.dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(skills, null, 2)}\n`);
console.log(
  `Extracted ${skills.length} public built-in skills (${visible.length} visible) to ${path.relative(root, outputPath)}.`,
);
