type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function unwrapAuthPayload(value: unknown): unknown {
  if (!isRecord(value) || !isRecord(value.data)) return value;
  return value.data;
}

export function extractAuthToken(value: unknown): string {
  if (!isRecord(value)) return '';
  if (typeof value.token === 'string' && value.token.trim()) {
    return value.token.trim();
  }

  const data = value.data;
  if (isRecord(data) && typeof data.token === 'string' && data.token.trim()) {
    return data.token.trim();
  }

  const firstRecord = (() => {
    if (Array.isArray(value)) return isRecord(value[0]) ? value[0] : null;
    if (Array.isArray(data)) return isRecord(data[0]) ? data[0] : null;
    if (isRecord(data) && Array.isArray(data.list)) {
      return isRecord(data.list[0]) ? data.list[0] : null;
    }
    if (isRecord(data)) return data;
    return value;
  })();
  if (!firstRecord) return '';

  for (const key of [
    'token',
    'secretKey',
    'refresh_token',
    'secret_key',
  ] as const) {
    const candidate = firstRecord[key];
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return '';
}

export function authResponseError(value: unknown, fallback: string) {
  if (!isRecord(value)) return fallback;
  if (typeof value.message === 'string' && value.message.trim()) {
    return value.message.trim();
  }
  if (isRecord(value.error) && typeof value.error.message === 'string') {
    return value.error.message;
  }
  if (typeof value.error === 'string' && value.error.trim()) {
    return value.error.trim();
  }
  return fallback;
}

export function isSuccessfulAuthResponse(value: unknown) {
  if (!isRecord(value)) return false;
  if (value.status === false || value.success === false || value.error) {
    return false;
  }
  if (value.code !== undefined) {
    return ['200', '20000'].includes(String(value.code));
  }
  return (
    value.status === true ||
    value.success === true ||
    'token' in value ||
    (isRecord(value.data) &&
      ('token' in value.data || 'secretKey' in value.data))
  );
}
