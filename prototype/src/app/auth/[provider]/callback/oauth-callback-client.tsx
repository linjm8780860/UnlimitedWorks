'use client';

import { LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  establishBizyairSession,
} from '@/features/auth/auth-client';
import {
  authResponseError,
  extractAuthToken,
  isSuccessfulAuthResponse,
  unwrapAuthPayload,
} from '@/features/auth/auth-payload';
import { useAuthStore } from '@/features/auth/auth-store';

export function OAuthCallbackClient({
  provider,
  queryString,
}: {
  provider: string;
  queryString: string;
}) {
  const [message, setMessage] = useState('正在完成 BizyAir 登录…');
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    let cancelled = false;

    const run = async () => {
      const params = new URLSearchParams(queryString);
      params.set('redirect_uri', window.location.origin);
      const response = await fetch(
        `/api/special/meta/v1/auth/${encodeURIComponent(provider)}/callback?${params.toString()}`,
        { credentials: 'include', cache: 'no-store' },
      );
      const payload = await response.json().catch(() => null);
      if (cancelled) return;
      if (!response.ok || !isSuccessfulAuthResponse(payload)) {
        const error = authResponseError(payload, 'BizyAir OAuth 登录失败。');
        window.location.replace(
          `/auth/failed?message=${encodeURIComponent(error)}`,
        );
        return;
      }

      const token = extractAuthToken(unwrapAuthPayload(payload));
      if (!token) {
        window.location.replace(
          `/auth/failed?message=${encodeURIComponent('BizyAir 未返回登录 Token。')}`,
        );
        return;
      }

      const user = await establishBizyairSession(token);
      if (cancelled) return;
      useAuthStore.getState().setSession(true, user);
      let nextPath = '/';
      try {
        nextPath = sessionStorage.getItem('uw-auth-next') || '/';
        sessionStorage.removeItem('uw-auth-next');
      } catch {
        nextPath = '/';
      }
      window.location.replace(nextPath.startsWith('/') ? nextPath : '/');
    };

    void run().catch((cause) => {
      if (cancelled) return;
      setMessage(cause instanceof Error ? cause.message : '登录失败');
      window.setTimeout(() => {
        window.location.replace(
          `/auth/failed?message=${encodeURIComponent(
            cause instanceof Error ? cause.message : '登录失败',
          )}`,
        );
      }, 600);
    });
    return () => {
      cancelled = true;
    };
  }, [provider, queryString]);

  return (
    <main className="grid min-h-screen place-items-center bg-[#08090b] text-white">
      <div className="flex flex-col items-center gap-3 text-sm text-zinc-400">
        <LoaderCircle size={22} className="animate-spin text-emerald-400" />
        {message}
      </div>
    </main>
  );
}
