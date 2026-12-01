export type EndpointDiagnosticTarget = {
  id: string;
  label: string;
  url: string;
};

export type EndpointDiagnosticResult = EndpointDiagnosticTarget & {
  ok: boolean;
  status?: number;
  latencyMs: number;
  error?: string;
};

export type CloudinaryDiagnosticResult = {
  ok: boolean;
  status?: number;
  latencyMs: number;
  error?: string;
};

export async function requestEndpointDiagnostics(
  targets: EndpointDiagnosticTarget[],
  options: { signal?: AbortSignal } = {},
) {
  const response = await fetch('/api/diagnostics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targets }),
    signal: options.signal,
  });
  const payload = (await response.json()) as {
    results?: EndpointDiagnosticResult[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.error || `Diagnostics failed with ${response.status}`);
  }
  return payload.results ?? [];
}

export async function requestCloudinaryDiagnostics(
  config: {
    cloudName: string;
    apiKey: string;
    apiSecret: string;
  },
  options: { signal?: AbortSignal } = {},
) {
  const response = await fetch('/api/diagnostics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cloudinary: config }),
    signal: options.signal,
  });
  const payload = (await response.json()) as {
    cloudinary?: CloudinaryDiagnosticResult;
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.error || `Cloudinary diagnostics failed with ${response.status}`);
  }
  if (!payload.cloudinary) {
    throw new Error('Cloudinary diagnostics returned no result');
  }
  return payload.cloudinary;
}
