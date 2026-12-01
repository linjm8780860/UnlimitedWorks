'use client';

import { create } from 'zustand';
import type { BizyairUser } from '@/lib/auth-session';

type AuthState = {
  authenticated: boolean;
  ready: boolean;
  user: BizyairUser | null;
  setSession: (authenticated: boolean, user?: BizyairUser | null) => void;
  setUser: (user: BizyairUser | null) => void;
  reset: () => void;
};

export const useAuthStore = create<AuthState>((set) => ({
  authenticated: false,
  ready: false,
  user: null,
  setSession: (authenticated, user = null) =>
    set({ authenticated, ready: true, user }),
  setUser: (user) => set({ user }),
  reset: () => set({ authenticated: false, ready: true, user: null }),
}));
