'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

type ProEntitlementState = {
  localResearchUnlocked: boolean;
  activationCode: string;
  activatedAt?: number;
  localDeviceId: string;
  activateWithCode: (code: string) => boolean;
  setLocalResearchUnlocked: (unlocked: boolean) => void;
};

function createDeviceId() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? `local-${crypto.randomUUID()}`
    : `local-${Date.now()}`;
}

export const useProEntitlementStore = create<ProEntitlementState>()(
  persist(
    (set) => ({
      localResearchUnlocked: false,
      activationCode: '',
      localDeviceId: createDeviceId(),
      activateWithCode: (code) => {
        const normalized = code.trim();
        if (normalized.length < 4) return false;
        set({
          localResearchUnlocked: true,
          activationCode: normalized,
          activatedAt: Date.now(),
        });
        return true;
      },
      setLocalResearchUnlocked: (localResearchUnlocked) =>
        set((state) => ({
          localResearchUnlocked,
          activatedAt: localResearchUnlocked
            ? state.activatedAt ?? Date.now()
            : undefined,
        })),
    }),
    {
      name: 'uw-next-pro-entitlement-domain',
      version: 1,
      partialize: (state) => ({
        localResearchUnlocked: state.localResearchUnlocked,
        activationCode: state.activationCode,
        activatedAt: state.activatedAt,
        localDeviceId: state.localDeviceId || createDeviceId(),
      }),
    },
  ),
);
