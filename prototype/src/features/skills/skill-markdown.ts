export type ParsedSkillMarkdown = {
  name: string;
  description: string;
  whenToUse: string;
  content: string;
  category: string;
  slash: boolean;
  implicit: boolean;
};

function frontMatterValue(frontMatter: string, key: string) {
  return frontMatter.match(new RegExp(`^${key}:\\s*(.+)$`, 'm'))?.[1]?.trim();
}

function booleanValue(value: string | undefined, fallback: boolean) {
  if (value === undefined) return fallback;
  return !['false', '0', 'no', 'off'].includes(value.toLowerCase());
}

export function parseSkillMarkdown(
  markdown: string,
  fallbackName = '',
): ParsedSkillMarkdown {
  const normalized = markdown.replace(/\r\n?/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const frontMatter = match?.[1] ?? '';
  const body = (match?.[2] ?? normalized).trim();
  const rawName =
    frontMatterValue(frontMatter, 'name') || fallbackName || 'skill';
  const name = rawName
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/^-+|-+$/g, '');
  const userInvocable = frontMatterValue(frontMatter, 'user-invocable');
  const implicit = frontMatterValue(
    frontMatter,
    'allow_implicit_invocation',
  );
  return {
    name,
    description:
      frontMatterValue(frontMatter, 'description') ||
      body
        .split('\n')
        .find((line) => line.trim() && !line.startsWith('#'))
        ?.trim()
        .slice(0, 160) ||
      '技能',
    whenToUse:
      frontMatterValue(frontMatter, 'when_to_use') ||
      frontMatterValue(frontMatter, 'whenToUse') ||
      '',
    content: body,
    category: frontMatterValue(frontMatter, 'category') || '自定义',
    slash: booleanValue(userInvocable, true),
    implicit: booleanValue(implicit, true),
  };
}

export function skillMarkdown(skill: {
  name: string;
  description: string;
  whenToUse: string;
  category: string;
  slash: boolean;
  implicit: boolean;
  content: string;
}) {
  return [
    '---',
    `name: ${skill.name}`,
    `description: ${skill.description}`,
    `when_to_use: ${skill.whenToUse}`,
    `category: ${skill.category}`,
    `user-invocable: ${skill.slash}`,
    `allow_implicit_invocation: ${skill.implicit}`,
    '---',
    '',
    skill.content,
  ].join('\n');
}
