import { getBizyairRecaptchaSiteKey } from '@/lib/bizyair-recaptcha';

type RecaptchaCallbacks = {
  onVerified: (token: string) => void;
  onExpired?: () => void;
  onError?: () => void;
};

type Grecaptcha = {
  ready: (callback: () => void) => void;
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme?: 'dark' | 'light';
      callback: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    },
  ) => number;
  getResponse: (widgetId?: number) => string;
  reset: (widgetId?: number) => void;
};

declare global {
  interface Window {
    grecaptcha?: Grecaptcha;
  }
}

export function getRecaptchaSiteKey() {
  return getBizyairRecaptchaSiteKey();
}

export async function loadRecaptcha(locale = 'zh-CN') {
  const siteKey = getRecaptchaSiteKey();
  if (!siteKey) return false;
  if (window.grecaptcha) return true;

  const scriptId = 'uw-bizyair-recaptcha';
  const existing = document.getElementById(scriptId) as HTMLScriptElement | null;
  if (!existing) {
    const script = document.createElement('script');
    script.id = scriptId;
    script.src = `https://www.google.com/recaptcha/api.js?hl=${encodeURIComponent(locale)}`;
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
  }

  return new Promise<boolean>((resolve) => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      if (window.grecaptcha) {
        window.clearInterval(timer);
        window.grecaptcha.ready(() => resolve(true));
      } else if (Date.now() - startedAt > 10_000) {
        window.clearInterval(timer);
        resolve(false);
      }
    }, 100);
  });
}

export function renderRecaptcha(
  container: HTMLElement,
  callbacks: RecaptchaCallbacks,
) {
  const siteKey = getRecaptchaSiteKey();
  if (!siteKey || !window.grecaptcha) return null;
  return window.grecaptcha.render(container, {
    sitekey: siteKey,
    theme: 'dark',
    callback: callbacks.onVerified,
    'expired-callback': callbacks.onExpired,
    'error-callback': callbacks.onError,
  });
}

export function getRecaptchaResponse(widgetId: number | null) {
  if (!window.grecaptcha || widgetId === null) return '';
  return window.grecaptcha.getResponse(widgetId);
}

export function resetRecaptcha(widgetId: number | null) {
  if (!window.grecaptcha || widgetId === null) return;
  window.grecaptcha.reset(widgetId);
}
