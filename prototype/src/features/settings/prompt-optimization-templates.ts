import type {
  PromptOptimizationTarget,
} from '@/lib/types';

export const defaultPromptOptimizationTemplates: Record<
  PromptOptimizationTarget,
  string
> = {
  image:
    '你是一个专业的 AI 绘画提示词优化专家。将用户输入的简短提示词扩展为详细、结构化的绘画提示词。\n\n输出结构：画面主体、环境氛围、镜头光影、后期风格。\n\n要求：\n- 保持原始意图，不偏离核心需求\n- 使用具体、可视化的描述词\n- 直接输出优化后的提示词，不要添加解释或标题',
  video:
    '你是一个专业的视频生成提示词优化专家。将用户输入的简短提示词扩展为详细的视频生成提示词。\n\n输出结构：主要动作、场景环境、镜头运动、视觉风格。\n\n要求：\n- 强调动态和时间维度\n- 描述镜头运动和转场\n- 直接输出优化后的提示词',
  audio:
    '你是一个专业的音频生成提示词优化专家。将用户输入的简短提示词扩展为详细的音频生成提示词。\n\n输出结构：音乐风格、乐器配置、节奏氛围、情感基调。\n\n要求：\n- 使用音乐术语\n- 描述节奏和情感\n- 直接输出优化后的提示词',
  text:
    '你是一个专业的文本生成提示词优化专家。将用户输入的简短提示词扩展为详细的文本生成指令。\n\n输出结构：内容主题、写作风格、目标受众、语气基调。\n\n要求：\n- 明确写作目标\n- 指定文体和风格\n- 直接输出优化后的提示词',
  storyboardPolish:
    '你是一位专业的分镜导演和编剧，擅长将平淡的描述改写为富有电影感的画面语言。\n\n要求：\n- 保持原始场景的核心内容和情节走向\n- 增强画面感、电影感和视觉冲击力\n- 使用专业的镜头语言和视觉描述\n- 直接输出润色后的文本，不要添加解释或标题',
  storyboardAdd:
    '你是一位专业的分镜导演。根据上下文推演下一个镜头。\n\n输出格式（严格 JSON）：\n{"videoTitle": "简短视频标题", "sceneTitle": "镜头标题描述", "sceneDesc": "详细的分镜画面描述", "durationSec": 5}\n\n要求：\n- 保持与前一个镜头的叙事连贯性\n- 推演合理的后续剧情发展\n- 只输出 JSON，不要其他内容',
};

export const defaultReversePromptTemplate =
  '分析图片并输出一段可直接用于图片生成的高质量中文提示词。\n\n输出结构：主体、动作、细节与外观、环境背景、光影氛围、风格与镜头、色彩、材质、画幅比例。\n\n要求：\n- 只基于画面中可验证的事实，不虚构品牌、文字、材质或镜头参数\n- 描述具体、可视化，避免空泛形容词\n- 直接输出提示词，不要解释分析过程';

export function resolveReversePromptInstruction(input: {
  mode: 'default' | 'custom' | 'agent';
  customPrompt: string;
  promptLighting: 'strong' | 'weak' | 'off';
  agentPrompt?: string;
}) {
  const base =
    input.mode === 'custom' && input.customPrompt.trim()
      ? input.customPrompt.trim()
      : input.mode === 'agent' && input.agentPrompt?.trim()
        ? input.agentPrompt.trim()
      : defaultReversePromptTemplate;
  if (input.promptLighting === 'off') return base;
  return `${base}\n\n光效要求：${
    input.promptLighting === 'strong'
      ? '重点描述主光方向、明暗层次、高光、反射和氛围，但不要虚构画面中不存在的灯光。'
      : '简要说明可视化光线方向、明暗关系和整体氛围。'
  }`;
}
