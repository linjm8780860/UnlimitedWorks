'use client';

import { useEffect } from 'react';
import { useAuthStore } from './auth-store';

export function AuthSessionRuntime() {
  useEffect(() => {
    let cancelled = false;
    void fetch('/api/auth/session?profile=1', {
      credentials: 'include',
      cache: 'no-store',
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Session request failed');
        return (await response.json()) as {
          authenticated?: boolean;
          user?: null;
        };
      })
      .then((session) => {
        if (!cancelled) {
          useAuthStore
            .getState()
            .setSession(Boolean(session.authenticated), session.user ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) useAuthStore.getState().setSession(false, null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return null;
}
