'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createId } from '@/lib/id';
import type {
  PromptAgentPreset,
  PromptCommand,
} from '@/lib/types';

const now = Date.now();

export const defaultPromptCommands: PromptCommand[] = [
  {
    id: 'prompt-angle-grid',
    type: 'Image',
    command: '/多机位九宫格',
    description: 'Generate 9 angles composition',
    createdAt: now,
  },
  {
    id: 'prompt-cinematic-light',
    type: 'Image',
    command: '/电影级光影校正',
    description: 'Cinematic lighting correction',
    createdAt: now,
  },
  {
    id: 'prompt-character-turnaround',
    type: 'Image',
    command: '/角色三视图生成',
    description: 'Character turnaround sheet',
    createdAt: now,
  },
  {
    id: 'prompt-predict-next',
    type: 'Video',
    command: '/画面推演 - 3秒后',
    description: 'Predict 3 seconds later',
    createdAt: now,
  },
  {
    id: 'prompt-infer-prev',
    type: 'Video',
    command: '/画面推演 - 5秒前',
    description: 'Infer 5 seconds before',
    createdAt: now,
  },
];

type PromptsState = {
  prompts: PromptCommand[];
  agents: PromptAgentPreset[];
  addPrompt: (prompt: Omit<PromptCommand, 'id' | 'createdAt'>) => PromptCommand;
  updatePrompt: (id: string, patch: Partial<PromptCommand>) => void;
  removePrompt: (id: string) => void;
  replacePrompts: (prompts: PromptCommand[]) => void;
  restoreDefaults: () => void;
  addAgent: (
    agent: Omit<PromptAgentPreset, 'id' | 'createdAt'>,
  ) => PromptAgentPreset;
  updateAgent: (id: string, patch: Partial<PromptAgentPreset>) => void;
  removeAgent: (id: string) => void;
};

export const usePromptsStore = create<PromptsState>()(
  persist(
    (set) => ({
      prompts: defaultPromptCommands,
      agents: [],
      addPrompt: (prompt) => {
        const next = { ...prompt, id: createId('prompt'), createdAt: Date.now() };
        set((state) => ({ prompts: [...state.prompts, next] }));
        return next;
      },
      updatePrompt: (id, patch) =>
        set((state) => ({
          prompts: state.prompts.map((prompt) =>
            prompt.id === id ? { ...prompt, ...patch } : prompt,
          ),
        })),
      removePrompt: (id) =>
        set((state) => ({
          prompts: state.prompts.filter((prompt) => prompt.id !== id),
        })),
      replacePrompts: (prompts) => set({ prompts }),
      restoreDefaults: () =>
        set({ prompts: defaultPromptCommands.map((prompt) => ({ ...prompt })) }),
      addAgent: (agent) => {
        const next = {
          ...agent,
          id: createId('prompt-agent'),
          createdAt: Date.now(),
        };
        set((state) => ({ agents: [...state.agents, next] }));
        return next;
      },
      updateAgent: (id, patch) =>
        set((state) => ({
          agents: state.agents.map((agent) =>
            agent.id === id ? { ...agent, ...patch } : agent,
          ),
        })),
      removeAgent: (id) =>
        set((state) => ({
          agents: state.agents.filter((agent) => agent.id !== id),
        })),
    }),
    {
      name: 'uw-next-prompts-domain',
      version: 3,
      migrate: (persisted) => {
        const state = persisted as Partial<PromptsState>;
        return {
          prompts: state.prompts ?? defaultPromptCommands,
          agents: state.agents ?? [],
        };
      },
      partialize: (state) => ({
        prompts: state.prompts,
        agents: state.agents,
      }),
    },
  ),
);
