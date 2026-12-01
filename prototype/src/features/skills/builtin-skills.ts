import builtInSkillDefinitions from '@/data/builtin-skills.json';

export const builtInSkills = builtInSkillDefinitions.map((skill) => ({
  id: skill.id,
  name: skill.name,
  displayName: skill.displayName,
  description: skill.description,
  whenToUse: skill.whenToUse,
  content: skill.content,
  source: 'built-in' as const,
  category: skill.category,
  enabled: true,
  slash: skill.slash,
  implicit: skill.implicit,
  userVisible: skill.userVisible,
  internal: skill.internal,
  requiresProject: skill.requiresProject,
  resourceStorage:
    skill.resourceStorage === 'program'
      ? ('program' as const)
      : ('filesystem' as const),
  resources: skill.resources.map(({ path, size }) => ({ path, size })),
  resourceContents: skill.resources,
}));

const skillCategoryLabels: Record<string, string> = {
  'agent-role': '创作角色',
  analysis: '分析',
  design: '视觉设计',
  ecommerce: '电商广告',
  general: '通用',
  generation: '创作生成',
  meta: '技能工具',
  review: '审核',
  social: '社媒',
  video: '视频',
};

const skillCategoryOrder = Object.keys(skillCategoryLabels);

export function skillCategoryLabel(category: string) {
  return skillCategoryLabels[category] ?? category;
}

export function skillCategories(skills: Array<{ category: string }>) {
  const available = new Set(skills.map((skill) => skill.category));
  const ordered = skillCategoryOrder.filter((category) =>
    available.has(category),
  );
  const custom = [...available].filter(
    (category) => !skillCategoryOrder.includes(category),
  );
  return [...ordered, ...custom].map((id) => ({
    id,
    label: skillCategoryLabel(id),
  }));
}
