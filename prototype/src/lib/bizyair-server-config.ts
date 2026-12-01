const DEFAULT_BIZYAIR_DOMAIN = 'bizyair.ai';

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, '');
}

function envOrigin(name: string, fallback: string) {
  const value = process.env[name]?.trim();
  return trimTrailingSlash(value || fallback);
}

const domain =
  process.env.UW_BIZYAIR_DOMAIN?.trim() || DEFAULT_BIZYAIR_DOMAIN;

export const bizyairOrigins = {
  api: envOrigin('UW_BIZYAIR_API_ORIGIN', `https://api.${domain}`),
  meta: envOrigin('UW_BIZYAIR_META_ORIGIN', `https://meta.${domain}`),
  finance: envOrigin(
    'UW_BIZYAIR_FINANCE_ORIGIN',
    `https://finance.${domain}`,
  ),
  pricing: envOrigin(
    'UW_BIZYAIR_PRICING_ORIGIN',
    `https://pricing.${domain}`,
  ),
  comfy: envOrigin('UW_BIZYAIR_COMFY_ORIGIN', `https://comfy.${domain}`),
} as const;

export type BizyairProxyService = keyof typeof bizyairOrigins;

export function resolveBizyairProxyTarget(pathname: string): string | null {
  const comfyMatch = /^\/comfy-api(\/.*)?$/.exec(pathname);
  if (comfyMatch) return `${bizyairOrigins.comfy}${comfyMatch[1] || ''}`;

  const match = /^\/api\/(meta|finance|pricing|v1)(\/.*)?$/.exec(pathname);
  if (!match) return null;

  const prefix = match[1];
  const rest = match[2] || '';
  if (prefix === 'meta') return `${bizyairOrigins.meta}${rest}`;
  if (prefix === 'finance') return `${bizyairOrigins.finance}${rest}`;
  if (prefix === 'pricing') return `${bizyairOrigins.pricing}${rest}`;
  return `${bizyairOrigins.api}${pathname.replace(/^\/api/, '')}`;
}

export function isPublicBizyairApiPath(pathname: string) {
  return (
    pathname === '/api/meta/v1/auth/email' ||
    pathname === '/api/meta/v1/auth/token'
  );
}
