export const WEB_FETCH_DEFAULT_MAX_CHARS = 1_000_000;
export const WEB_FETCH_MAX_CHARS = 4_000_000;
export const WEB_FETCH_MAX_RESPONSE_BYTES = 4_000_000;

export type WebFetchPreparedUrl = {
  url: string;
  headers?: Record<string, string>;
};

export function prepareWebFetchUrl(value: string): WebFetchPreparedUrl {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('web_fetch requires a valid URL');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('web_fetch only supports http/https URLs');
  }
  if (url.username || url.password) {
    throw new Error('web_fetch does not allow URL credentials');
  }
  const hostname = url.hostname.toLowerCase();
  const githubBlob =
    hostname === 'github.com'
      ? url.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/)
      : null;
  if (githubBlob) {
    return {
      url: `https://raw.githubusercontent.com/${githubBlob[1]}/${githubBlob[2]}/${githubBlob[3]}/${githubBlob[4]}`,
    };
  }
  const githubRepo =
    hostname === 'github.com'
      ? url.pathname.match(/^\/([^/]+)\/([^/]+)\/?$/)
      : null;
  if (githubRepo) {
    return {
      url: `https://api.github.com/repos/${githubRepo[1]}/${githubRepo[2]}/readme`,
      headers: {
        Accept: 'application/vnd.github.raw+json',
        'User-Agent': 'Unlimited-Works-UW-Harness',
      },
    };
  }
  return { url: url.toString() };
}

function decodeEntities(value: string) {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_match, decimal: string) =>
      String.fromCodePoint(Number.parseInt(decimal, 10)),
    );
}

export function extractWebFetchText(content: string, contentType = '') {
  if (!/html/i.test(contentType)) return content;
  return decodeEntities(
    content
      .replace(
        /<(script|style|noscript|svg|nav)\b[^>]*>[\s\S]*?<\/\1>/gi,
        ' ',
      )
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|section|article|li|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n'),
  ).trim();
}

export function paginateWebFetchText(input: {
  text: string;
  startChar?: number;
  maxChars?: number;
}) {
  const totalChars = input.text.length;
  const startChar = Math.max(
    0,
    Math.min(
      totalChars,
      Number.isFinite(input.startChar) ? Math.floor(Number(input.startChar)) : 0,
    ),
  );
  const maxChars = Math.max(
    1,
    Math.min(
      WEB_FETCH_MAX_CHARS,
      Number.isFinite(input.maxChars)
        ? Math.floor(Number(input.maxChars))
        : WEB_FETCH_DEFAULT_MAX_CHARS,
    ),
  );
  const endChar = Math.min(totalChars, startChar + maxChars);
  return {
    text: input.text.slice(startChar, endChar),
    startChar,
    endChar,
    nextStartChar: endChar < totalChars ? endChar : undefined,
    totalChars,
    truncated: endChar < totalChars,
    complete: endChar >= totalChars,
  };
}

export function isPrivateWebFetchAddress(hostname: string) {
  const normalized = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized === '::1' ||
    normalized === '::' ||
    normalized.startsWith('fe80:') ||
    normalized.startsWith('fc') ||
    normalized.startsWith('fd')
  ) {
    return true;
  }
  const mappedIpv4 = normalized.startsWith('::ffff:')
    ? normalized.slice('::ffff:'.length)
    : normalized;
  const parts = mappedIpv4.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) {
    return false;
  }
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

export function assertPublicWebFetchUrl(value: string) {
  const prepared = prepareWebFetchUrl(value);
  const url = new URL(prepared.url);
  const hostname = url.hostname.toLowerCase();
  if (isPrivateWebFetchAddress(hostname)) {
    throw new Error('web_fetch rejects private or localhost URLs');
  }
  return prepared;
}
