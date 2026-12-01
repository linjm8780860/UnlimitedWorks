'use client';

import { ArrowRight, Chrome, Mail } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  establishBizyairSession,
  loginBizyairWithEmailCode,
  sendBizyairEmailCode,
} from '@/features/auth/auth-client';
import { useAuthStore } from '@/features/auth/auth-store';
import {
  getRecaptchaResponse,
  getRecaptchaSiteKey,
  loadRecaptcha,
  renderRecaptcha,
  resetRecaptcha,
} from '@/lib/recaptcha-client';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_SECONDS = 60;

export function LoginForm({ nextPath }: { nextPath: string }) {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState<'send' | 'login' | null>(null);
  const [error, setError] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [recaptchaWidget, setRecaptchaWidget] = useState<number | null>(null);
  const recaptchaContainerRef = useRef<HTMLDivElement>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const recaptchaEnabled = Boolean(getRecaptchaSiteKey());

  useEffect(() => {
    if (window.location.hostname !== '127.0.0.1') return;
    const canonical = new URL(window.location.href);
    canonical.hostname = 'localhost';
    window.location.replace(canonical.toString());
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/auth/session', {
      credentials: 'include',
      cache: 'no-store',
    })
      .then((response) => response.json())
      .then((session: { authenticated?: boolean }) => {
        if (cancelled) return;
        if (session.authenticated) {
          window.location.replace(nextPath);
          return;
        }
        if (window.location.pathname !== '/login') {
          const query = new URLSearchParams({ next: nextPath });
          window.history.replaceState(
            null,
            '',
            `/login?${query.toString()}`,
          );
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [nextPath]);

  useEffect(() => {
    if (!recaptchaEnabled) return;
    let cancelled = false;
    void loadRecaptcha().then((loaded) => {
      if (!loaded || cancelled || !recaptchaContainerRef.current) return;
      const widget = renderRecaptcha(recaptchaContainerRef.current, {
        onVerified: () => setError(''),
        onExpired: () => setError('验证已过期，请重新勾选。'),
        onError: () => setError('reCAPTCHA 加载失败，请刷新页面重试。'),
      });
      if (!cancelled) setRecaptchaWidget(widget);
    });
    return () => {
      cancelled = true;
    };
  }, [recaptchaEnabled]);

  useEffect(() => {
    if (!resendAt) return;
    const update = () => {
      const remaining = Math.max(0, Math.ceil((resendAt - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (!remaining) setResendAt(0);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);

  useEffect(() => {
    if (step === 'code' && pending === null) codeInputRef.current?.focus();
  }, [pending, step]);

  const finishLogin = async (token: string) => {
    const user = await establishBizyairSession(token);
    useAuthStore.getState().setSession(true, user);
    window.location.replace(nextPath);
  };

  const sendCode = async () => {
    if (pending || resendAt > Date.now()) return;
    const normalizedEmail = email.trim();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setError('请输入有效的邮箱地址。');
      return;
    }
    if (recaptchaEnabled && !getRecaptchaResponse(recaptchaWidget)) {
      setError('请先完成人机验证。');
      return;
    }

    setPending('send');
    setError('');
    try {
      await sendBizyairEmailCode(
        normalizedEmail,
        getRecaptchaResponse(recaptchaWidget) || null,
      );
      setEmail(normalizedEmail);
      setStep('code');
      setCode('');
      setResendAt(Date.now() + RESEND_SECONDS * 1000);
      resetRecaptcha(recaptchaWidget);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : '验证码发送失败，请稍后重试。',
      );
    } finally {
      setPending(null);
    }
  };

  const submitCode = async () => {
    if (pending) return;
    if (!/^\d{6}$/.test(code.trim())) {
      setError('请输入 6 位验证码。');
      return;
    }

    setPending('login');
    setError('');
    try {
      const token = await loginBizyairWithEmailCode(email, code.trim());
      await finishLogin(token);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : '登录失败，请检查验证码。',
      );
    } finally {
      setPending(null);
    }
  };

  const startOAuth = (provider: 'google' | 'discord') => {
    try {
      sessionStorage.setItem('uw-auth-next', nextPath);
    } catch {
      // Session storage is optional.
    }
    const query = new URLSearchParams({
      provider,
      redirect_uri: `${window.location.origin}/auth/${provider}/callback`,
    });
    window.location.href = `/api/special/meta/v1/auth?${query.toString()}`;
  };

  return (
    <div className="flex w-full flex-col gap-7">
      <div className="grid gap-3">
        <button
          type="button"
          onClick={() => startOAuth('google')}
          className="flex h-14 items-center justify-center gap-3 rounded-full border border-white/10 bg-white/[.045] text-sm font-semibold text-white transition hover:border-white/20 hover:bg-white/[.07]"
        >
          <Chrome size={18} />
          使用 Google 登录
        </button>
        <button
          type="button"
          onClick={() => startOAuth('discord')}
          className="flex h-14 items-center justify-center gap-3 rounded-full border border-white/10 bg-white/[.045] text-sm font-semibold text-white transition hover:border-white/20 hover:bg-white/[.07]"
        >
          <span
            aria-hidden="true"
            className="grid size-[18px] place-items-center rounded bg-indigo-500 text-[10px] font-black"
          >
            D
          </span>
          使用 Discord 登录
        </button>
      </div>

      <div className="flex items-center gap-3 text-[10px] uppercase tracking-[.18em] text-zinc-600">
        <div className="h-px flex-1 bg-white/10" />
        邮箱验证码
        <div className="h-px flex-1 bg-white/10" />
      </div>

      <form
        className="grid gap-3"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (step === 'code') void submitCode();
          else void sendCode();
        }}
      >
        <label className="grid gap-1.5 text-[11px] font-medium text-zinc-400">
          邮箱
          <span className="relative">
            <Mail
              size={15}
              className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-zinc-600"
            />
            <input
              type="email"
              autoComplete="email"
              value={email}
              readOnly={step === 'code'}
              onChange={(event) => {
                setEmail(event.target.value);
                if (error) setError('');
              }}
              placeholder="name@example.com"
              className="h-12 w-full rounded-full border border-white/10 bg-black/30 pl-11 pr-4 text-sm text-white outline-none transition placeholder:text-zinc-600 focus:border-emerald-500/50 focus:ring-2 focus:ring-emerald-500/10"
            />
          </span>
        </label>

        {step === 'code' && (
          <label className="grid gap-1.5 text-[11px] font-medium text-zinc-400">
            验证码
            <input
              ref={codeInputRef}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => {
                setCode(event.target.value.replace(/\D/g, ''));
                if (error) setError('');
              }}
              placeholder="6 位数字"
              className="h-12 w-full rounded-full border border-white/10 bg-black/30 px-4 text-sm tracking-[.35em] text-white outline-none transition placeholder:tracking-normal placeholder:text-zinc-600 focus:border-emerald-500/50 focus:ring-2 focus:ring-emerald-500/10"
            />
          </label>
        )}

        {recaptchaEnabled && step === 'email' && (
          <div
            ref={recaptchaContainerRef}
            className="flex min-h-[78px] justify-center"
          />
        )}

        {error && (
          <p role="alert" className="text-xs leading-5 text-rose-400">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={pending !== null || (step === 'email' && resendAt > 0)}
          className="mt-1 flex h-12 items-center justify-center gap-2 rounded-full bg-emerald-500 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-wait disabled:opacity-55"
        >
          {pending === 'send'
            ? '正在发送验证码…'
            : pending === 'login'
              ? '正在登录…'
              : step === 'code'
                ? '登录 Unlimited Works'
                : '发送验证码'}
          <ArrowRight size={15} />
        </button>

        {step === 'code' && (
          <button
            type="button"
            disabled={secondsLeft > 0 || pending !== null}
            onClick={() => void sendCode()}
            className="text-xs text-zinc-500 transition hover:text-zinc-300 disabled:cursor-default disabled:opacity-60"
          >
            {secondsLeft > 0 ? `${secondsLeft}s 后可重新发送` : '重新发送验证码'}
          </button>
        )}
      </form>
    </div>
  );
}
