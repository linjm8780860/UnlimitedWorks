import type { Skill } from '@/lib/types';
import { readSkillResourceText } from './skill-directory-repository';

const MAX_SKILL_CONTEXT_CHARS = 48_000;
const MAX_RESOURCE_CHARS = 12_000;
const FILE_REFERENCE = /\{\{\s*file:([^}]+?)\s*\}\}/g;
const STOP_WORDS = new Set([
  '需要',
  '可以',
  '使用',
  '进行',
  '任务',
  '用户',
  '内容',
  '方案',
  '输出',
  '以及',
  '一个',
  '这个',
  '当前',
  'the',
  'and',
  'for',
  'with',
  'use',
  'when',
  'user',
  'task',
]);

function scopedSkills(skills: Skill[], projectId?: string) {
  return skills.filter(
    (skill) =>
      skill.enabled &&
      (skill.source !== 'project' ||
        Boolean(projectId && skill.projectId === projectId)),
  );
}

function promptWords(value: string) {
  const words = value
    .toLowerCase()
    .match(/[\p{Script=Han}]{2,}|[a-z0-9][a-z0-9_-]{1,}/gu);
  return (words ?? []).filter((word) => !STOP_WORDS.has(word));
}

function implicitScore(skill: Skill, prompt: string) {
  const normalizedPrompt = prompt.toLowerCase();
  const phrases = [
    skill.name,
    skill.description,
    skill.whenToUse,
    skill.category,
  ]
    .flatMap((value) => [
      value,
      ...value.split(/[\s,，。；;:：/|()[\]{}]+/),
    ])
    .map((value) => value.trim().toLowerCase())
    .filter((value) => value.length >= 2 && !STOP_WORDS.has(value));
  let score = 0;
  for (const phrase of new Set(phrases)) {
    if (normalizedPrompt.includes(phrase)) score += phrase.length >= 4 ? 2 : 1;
  }
  for (const word of promptWords(skill.whenToUse)) {
    if (normalizedPrompt.includes(word)) score += 1;
  }
  return score;
}

function explicitSkill(skills: Skill[], prompt: string) {
  const name = prompt.startsWith('/')
    ? prompt.slice(1).split(/\s/)[0]?.trim()
    : '';
  if (!name) return undefined;
  return skills.find((skill) => skill.slash && skill.name === name);
}

async function expandedContent(skill: Skill) {
  const missing: string[] = [];
  let content = skill.content.replace(
    FILE_REFERENCE,
    (_reference, rawPath: string) => {
      missing.push(rawPath);
      return `[资源待加载: ${rawPath}]`;
    },
  );
  for (const path of new Set(missing)) {
    const embedded = skill.resourceContents?.find(
      (resource) => resource.path === path,
    )?.text;
    const resource =
      embedded ?? (await readSkillResourceText(skill.id, path));
    if (resource === undefined) continue;
    content = content.replaceAll(
      `[资源待加载: ${path}]`,
      resource.slice(0, MAX_RESOURCE_CHARS),
    );
  }
  return content;
}

export async function buildSkillSystemContext(input: {
  skills: Skill[];
  prompt: string;
  projectId?: string;
}) {
  const available = scopedSkills(input.skills, input.projectId);
  const explicit = explicitSkill(available, input.prompt);
  const matched = explicit
    ? []
    : available
        .filter((skill) => skill.implicit)
        .map((skill) => ({ skill, score: implicitScore(skill, input.prompt) }))
        .filter((item) => item.score > 0)
        .sort((left, right) => right.score - left.score)
        .slice(0, 2)
        .map((item) => item.skill);
  const selected = explicit ? [explicit] : matched;
  const catalog = available.filter((skill) => skill.implicit);
  if (catalog.length === 0 && selected.length === 0) {
    return { context: '', invokedSkillNames: [] };
  }
  const sections: string[] = [
    '[技能运行时]',
    '按以下技能的适用范围决定是否遵循；显式 Slash 技能必须作为本轮任务的领域规则。',
  ];
  if (catalog.length > 0) {
    sections.push(
      '<可用技能>',
      ...catalog.map(
        (skill) =>
          `- ${skill.name}: ${skill.description}${
            skill.whenToUse ? ` | 使用时机: ${skill.whenToUse}` : ''
          }`,
      ),
      '</可用技能>',
    );
  }
  for (const skill of selected) {
    sections.push(
      `<技能 name="${skill.name}" mode="${explicit ? 'slash' : 'implicit'}">`,
      skill.whenToUse ? `使用时机：${skill.whenToUse}` : '',
      await expandedContent(skill),
      '</技能>',
    );
  }
  const context = sections.filter(Boolean).join('\n');
  return {
    context: context.slice(0, MAX_SKILL_CONTEXT_CHARS),
    invokedSkillNames: selected.map((skill) => skill.name),
  };
}

export async function withSkillSystemPrompt(input: {
  skills: Skill[];
  prompt: string;
  projectId?: string;
  systemPrompt: string;
}) {
  const skillContext = await buildSkillSystemContext(input);
  return skillContext.context
    ? `${skillContext.context}\n\n${input.systemPrompt}`
    : input.systemPrompt;
}
