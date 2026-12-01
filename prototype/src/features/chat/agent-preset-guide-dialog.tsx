'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { Modal } from '@/components/ui/modal';
import type { AgentMode, PromptAgentPreset } from '@/lib/types';
import { agentModeCopy } from './chat-constants';

type GuideExample = {
  title: string;
  prompt: string;
  outcome: string;
};

type Guide = {
  intro: string;
  sections: Array<{ title: string; body: string }>;
  examples: GuideExample[];
};

const builtInGuides: Record<AgentMode, Guide> = {
  standard: {
    intro:
      '新建任务时选择「标准模式」，说明要完成什么、相关文件在哪里，以及怎样判断任务完成。',
    sections: [
      {
        title: '工作方式',
        body:
          'Agent 直接调用工具来读写文件、检索资料和执行终端命令。包含 Skills、计划、目标、子 Agent、工作流和上下文压缩等能力。',
      },
      {
        title: '什么时候选',
        body:
          '日常编程、文件处理和资料整理可以从这里开始。标准模式也能编写脚本、批量处理文件；PTC 改变的是工具调用方式，批量任务并不必须使用 PTC。',
      },
    ],
    examples: [
      {
        title: '修复一个问题',
        prompt:
          '搜索表单连续提交两次后，结果会消失。请定位原因、修复问题并运行相关测试，最后说明原因和修改内容。',
        outcome: '代码修改、相关测试结果，以及问题原因说明。',
      },
      {
        title: '整理项目资料',
        prompt:
          '阅读项目中的 Markdown 记录，整理已经达成的结论和仍待确认的问题，并附上对应文件链接。',
        outcome: '一份带来源引用的总结，方便回到原文核对。',
      },
    ],
  },
  ptc: {
    intro:
      '新建任务时选择「PTC 模式」，说明输入文件、处理规则和输出格式。代码由 Agent 编写。',
    sections: [
      {
        title: '怎样调用工具',
        body:
          'PTC 是 Programmatic Tool Calling，即通过程序调用工具。当前预设让 Agent 通过 run_code 编写 TypeScript 程序，使用生成的工具 SDK 发起调用。程序可以组织循环、条件判断、错误处理，以及适合并发执行的调用。',
      },
      {
        title: '哪些结果交给模型',
        body:
          '工具返回的数据先交给程序，经过筛选、计算或合并，再通过输出或返回值交给模型；图片结果会另行附加。程序中的工具调用仍会被记录，也仍受工具权限约束。',
      },
      {
        title: '与标准模式的区别',
        body:
          '两种模式都能编程、批量处理文件。标准模式直接向模型提供各个工具；PTC 让模型用代码组织工具调用。当前 PTC 预设未启用 workflow 工具。速度和 token 用量取决于具体任务与结果处理方式。',
      },
    ],
    examples: [
      {
        title: '批量检查配置文件',
        prompt:
          '检查 configs/ 下所有 JSON 文件，按照 schema.json 找出缺失字段和不合法的值。每个问题写成 CSV 中的一行；读取失败的文件也记入报告，继续检查其余文件。保留原文件。',
        outcome: '问题汇总和一份 CSV 报告。',
      },
      {
        title: '汇总错误日志',
        prompt:
          '分析 logs/ 下的日志，按服务和错误类型统计次数，列出出现最多的十类错误，每类保留一条示例。完整统计另存为 CSV。',
        outcome: '高频错误摘要和完整统计表。',
      },
    ],
  },
  minimal: {
    intro:
      '新建任务时选择「极简模式」。做对照测试时，保持模型、权限、任务输入和工作区起始状态一致。',
    sections: [
      {
        title: '保留哪些能力',
        body:
          '仅提供一个持久 Shell 工具，并使用固定系统提示词。内置预设不加载 Skills、计划、上下文压缩，也不注入标准运行时上下文。',
      },
      {
        title: '什么时候选',
        body:
          '适合作为实验和对照测试的基线。Agent 仍能通过终端命令读写文件、运行脚本，但缺少管理长任务的内置辅助能力。工具少，不代表对新手更容易。',
      },
    ],
    examples: [
      {
        title: '对比基础修复表现',
        prompt:
          '运行这个项目的测试，找出失败原因，做最小修复，再运行相关测试并报告结果。',
        outcome:
          '分别用标准模式和极简模式，从相同的工作区状态执行这条任务，再对比过程和最终修改。',
      },
    ],
  },
  creative: {
    intro:
      '新建任务时选择「创造模式」，说明希望增加什么能力、从哪里使用，以及怎样验证效果。',
    sections: [
      {
        title: '可以创造什么',
        body:
          '创造模式具备标准任务工具，并增加运行时检查、持久化插件管理，以及插件和 Agent 预设的开发指引。可以编写插件来添加功能或界面，也可以组合工具和提示词，创建适合特定任务的模式。',
      },
      {
        title: '插件与模式的关系',
        body:
          '插件为应用增加能力，例如工具、服务连接或界面入口。模式是一份 Agent 预设，用来选择任务可用的工具，并约定 Agent 的工作方式。自定义模式中也可以使用自己开发的插件。',
      },
      {
        title: '怎样让成果生效',
        body:
          '可以要求 Agent 完成安装并验证实际效果。插件可能即时加载，也可能需要重启，取决于修改内容；新建的模式在创建新任务时选择。',
      },
    ],
    examples: [
      {
        title: '添加一个界面',
        prompt:
          '写一个插件，在侧栏增加「项目笔记」入口，列出当前工作区的 Markdown 文件，点击后能预览内容。完成安装并验证页面能打开。',
        outcome: '带侧栏入口和预览页的插件，以及仍需完成的生效步骤。',
      },
      {
        title: '创建自己的模式',
        prompt:
          '基于标准模式创建「代码审查」模式，优先检查潜在错误和测试缺口，指出文件与行号，修改文件前先询问我。保存成可选择的预设。',
        outcome: '可在新任务中选择的自定义模式。',
      },
    ],
  },
};

export function AgentPresetGuideDialog({
  open,
  onClose,
  mode,
  customAgent,
}: {
  open: boolean;
  onClose: () => void;
  mode: AgentMode;
  customAgent?: PromptAgentPreset;
}) {
  const [tab, setTab] = useState<'explanation' | 'usage'>('explanation');
  const [copied, setCopied] = useState('');
  const guide = customAgent
    ? {
        intro:
          '该自定义 Agent 会把以下 System Prompt 注入从新任务开始的所有 Chat 请求。',
        sections: [
          {
            title: '自定义 Agent',
            body:
              customAgent.systemPrompt ||
              '该 Agent 没有配置额外的 System Prompt。',
          },
          {
            title: '使用方式',
            body:
              '自定义 Agent 会在新任务开始时固定到会话，并作为 System Prompt 注入当前 Chat 运行时。工具与访问权限仍由内置模式和权限设置决定。',
          },
        ],
        examples: builtInGuides.standard.examples,
      }
    : builtInGuides[mode];
  const name = customAgent?.name ?? agentModeCopy[mode].label;

  const copyExample = async (example: GuideExample, index: number) => {
    try {
      await navigator.clipboard.writeText(example.prompt);
      setCopied(`${index}`);
      window.setTimeout(() => setCopied(''), 1_500);
    } catch {
      setCopied('');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={name}
      width="max-w-[640px]"
      className="h-[min(600px,calc(100vh-32px))]"
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="px-7 pb-5 pt-6">
          <p className="max-w-[560px] text-sm leading-[22px] text-zinc-500 dark:text-zinc-400">
            {guide.intro}
          </p>
          <div className="mt-5 flex h-8 items-center gap-1 rounded-lg bg-black/[.04] p-0.5 dark:bg-white/[.06]">
            <button
              type="button"
              aria-label="模式说明"
              onClick={() => setTab('explanation')}
              className={`h-7 flex-1 rounded-md text-xs ${
                tab === 'explanation'
                  ? 'bg-white text-zinc-900 shadow-sm dark:bg-white/10 dark:text-white'
                  : 'text-zinc-500'
              }`}
            >
              模式说明
            </button>
            <button
              type="button"
              aria-label="如何使用"
              onClick={() => setTab('usage')}
              className={`h-7 flex-1 rounded-md text-xs ${
                tab === 'usage'
                  ? 'bg-white text-zinc-900 shadow-sm dark:bg-white/10 dark:text-white'
                  : 'text-zinc-500'
              }`}
            >
              如何使用
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-6">
          {tab === 'explanation' ? (
            <div className="space-y-7">
              {guide.sections.map((section) => (
                <section key={section.title}>
                  <h3 className="text-base font-semibold">{section.title}</h3>
                  <p className="mt-2.5 text-base leading-[26px] text-zinc-700 dark:text-zinc-300">
                    {section.body}
                  </p>
                </section>
              ))}
            </div>
          ) : (
            <div className="space-y-7">
              {guide.examples.map((example, index) => (
                <section key={example.title}>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold">
                      {example.title}
                    </h3>
                    <button
                      type="button"
                      aria-label={`复制示例任务 ${example.title}`}
                      onClick={() => void copyExample(example, index)}
                      className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-xs text-zinc-500 hover:bg-black/5 hover:text-zinc-800 dark:hover:bg-white/[.06] dark:hover:text-zinc-200"
                    >
                      {copied === `${index}` ? (
                        <Check size={12} className="text-emerald-500" />
                      ) : (
                        <Copy size={12} />
                      )}
                      {copied === `${index}` ? '已复制' : '复制'}
                    </button>
                  </div>
                  <blockquote className="mt-2.5 rounded-xl bg-zinc-100 px-4 py-3.5 text-base leading-[26px] dark:bg-white/[.06]">
                    {example.prompt}
                  </blockquote>
                  <p className="mt-2 text-sm leading-[22px] text-zinc-500 dark:text-zinc-400">
                    预期产出：{example.outcome}
                  </p>
                </section>
              ))}
            </div>
          )}
        </div>
        <div className="flex shrink-0 justify-end border-t border-zinc-200 px-7 py-4 dark:border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-lg bg-zinc-900 px-4 text-xs font-medium text-white dark:bg-white dark:text-zinc-900"
          >
            关闭
          </button>
        </div>
      </div>
    </Modal>
  );
}
