'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createId } from '@/lib/id';
import type { Skill } from '@/lib/types';
import { migrateLegacySkillsStore } from '@/features/shared/legacy-migration';
import { deleteSkillDirectoryData } from './skill-directory-repository';

migrateLegacySkillsStore();

const BUILTIN_SKILL_CREATED_AT = 0;
const BUILTIN_CATALOG_VERSION = 4;
let builtinCatalogPromise:
  | Promise<typeof import('./builtin-skills')>
  | undefined;

function loadBuiltinCatalog() {
  builtinCatalogPromise ??= import('./builtin-skills');
  return builtinCatalogPromise;
}

function createBuiltInSkills(
  builtInSkills: Awaited<ReturnType<typeof loadBuiltinCatalog>>['builtInSkills'],
): Skill[] {
  return builtInSkills.map((skill) => ({
    ...skill,
    createdAt: BUILTIN_SKILL_CREATED_AT,
  }));
}

function mergeBuiltInSkills(
  skills: Skill[],
  builtInSkills: Awaited<ReturnType<typeof loadBuiltinCatalog>>['builtInSkills'],
) {
  const existingIds = new Set(skills.map((skill) => skill.id));
  return [
    ...skills,
    ...createBuiltInSkills(builtInSkills).filter(
      (skill) => !existingIds.has(skill.id),
    ),
  ];
}

type SkillsState = {
  skills: Skill[];
  builtinCatalogVersion: number;
  initializeBuiltInSkills: () => Promise<void>;
  addSkill: (skill: Omit<Skill, 'id' | 'createdAt'>) => Skill;
  updateSkill: (id: string, patch: Partial<Skill>) => void;
  removeSkill: (id: string) => void;
  restoreBuiltInSkills: () => Promise<void>;
  resetBuiltInSkills: () => Promise<void>;
};

export const useSkillsStore = create<SkillsState>()(
  persist(
    (set, get) => ({
      skills: [],
      builtinCatalogVersion: 0,
      initializeBuiltInSkills: async () => {
        if (get().builtinCatalogVersion >= BUILTIN_CATALOG_VERSION) return;
        const { builtInSkills } = await loadBuiltinCatalog();
        const builtInSkillIds = new Set(
          builtInSkills.map((skill) => skill.id),
        );
        set((state) => {
          if (state.builtinCatalogVersion >= BUILTIN_CATALOG_VERSION) {
            return state;
          }
          const currentSkills = state.skills.filter(
            (skill) =>
              skill.source !== 'built-in' || builtInSkillIds.has(skill.id),
          );
          return {
            skills: mergeBuiltInSkills(currentSkills, builtInSkills),
            builtinCatalogVersion: BUILTIN_CATALOG_VERSION,
          };
        });
      },
      addSkill: (skill) => {
        const existing = get().skills.find(
          (item) =>
            item.name === skill.name &&
            item.source === skill.source &&
            item.projectId === skill.projectId,
        );
        const next = {
          ...skill,
          id: existing?.id ?? createId('skill'),
          createdAt: existing?.createdAt ?? Date.now(),
        };
        set((state) => ({
          skills: [
            ...state.skills.filter((item) => item.id !== next.id),
            next,
          ],
        }));
        return next;
      },
      updateSkill: (id, patch) =>
        set((state) => ({
          skills: state.skills.map((item) =>
            item.id === id ? { ...item, ...patch } : item,
          ),
        })),
      removeSkill: (id) => {
        set((state) => ({
          skills: state.skills.filter((item) => item.id !== id),
        }));
        void deleteSkillDirectoryData(id).catch(() => undefined);
      },
      restoreBuiltInSkills: async () => {
        const { builtInSkills } = await loadBuiltinCatalog();
        set((state) => ({
          skills: mergeBuiltInSkills(state.skills, builtInSkills),
        }));
      },
      resetBuiltInSkills: async () => {
        const { builtInSkills } = await loadBuiltinCatalog();
        set((state) => ({
          skills: [
            ...state.skills.filter((skill) => skill.source !== 'built-in'),
            ...createBuiltInSkills(builtInSkills),
          ],
        }));
      },
    }),
    {
      name: 'uw-next-skills-domain',
      version: 5,
      migrate: (persisted) => {
        const state = persisted as
          | {
              skills?: Array<Skill & { implicit?: boolean }>;
              builtinCatalogVersion?: number;
            }
          | undefined;
        const persistedSkills = (state?.skills ?? []).map((skill) => ({
          ...skill,
          implicit:
            typeof skill.implicit === 'boolean'
              ? skill.implicit
              : skill.slash,
          userVisible: skill.userVisible ?? true,
        }));
        return {
          skills: persistedSkills,
          builtinCatalogVersion:
            state?.builtinCatalogVersion ?? 0,
        };
      },
      partialize: (state) => ({
        skills: state.skills,
        builtinCatalogVersion: state.builtinCatalogVersion,
      }),
    },
  ),
);

