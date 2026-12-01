export type DoubaoSearchEdition = 'global' | 'custom';
export type DoubaoSearchType = 'web' | 'image';

export type DoubaoSearchRequestInput = {
  apiKey: string;
  query: string;
  edition?: DoubaoSearchEdition;
  searchType?: DoubaoSearchType;
  count?: number;
  timeRange?: string;
  authLevel?: number;
  queryRewrite?: boolean;
  maxSnippetLength?: number;
  trafficTag?: string;
  endpoint?: string;
};

export type DoubaoSearchDocument = {
  rank: number;
  title: string;
  url: string;
  snippets: string[];
  publishTime?: string;
  hostname?: string;
};

export type DoubaoSearchResponse = {
  requestId: string;
  totalCount: number;
  documents: DoubaoSearchDocument[];
};

function recordValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function stringValue(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizedSearchType(value: unknown): DoubaoSearchType {
  return value === 'image' ? 'image' : 'web';
}

function normalizedEdition(value: unknown): DoubaoSearchEdition {
  return value === 'custom' ? 'custom' : 'global';
}

function validHttpUrl(value: string) {
  try {
    const parsed = new URL(value);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.toString() : '';
  } catch {
    return '';
  }
}

export function buildDoubaoSearchRequest(input: DoubaoSearchRequestInput) {
  const query = input.query.trim();
  if (query.length < 1 || query.length > 100) {
    throw new Error('query must contain 1-100 characters');
  }
  if (!input.apiKey.trim()) throw new Error('Doubao search API key is required');
  const edition = normalizedEdition(input.edition);
  const searchType = normalizedSearchType(input.searchType);
  const countLimit =
    edition === 'global' ? 20 : searchType === 'image' ? 5 : 50;
  const count = Math.max(
    1,
    Math.min(
      countLimit,
      Math.round(
        Number.isFinite(input.count) && Number(input.count) > 0
          ? Number(input.count)
          : 5,
      ),
    ),
  );
  const maxSnippetLength = Math.max(
    100,
    Math.min(
      3_000,
      Math.round(
        Number.isFinite(input.maxSnippetLength)
          ? Number(input.maxSnippetLength)
          : 800,
      ),
    ),
  );
  const body =
    edition === 'global'
      ? {
          Query: query,
          SearchType: searchType,
          DocCount: count,
          MaxSnippetLength: maxSnippetLength,
          MaxImageCountPerDoc: 1,
        }
      : {
          Query: query,
          SearchType: searchType,
          Count: count,
          ...(searchType === 'web'
            ? {
                NeedSummary: true,
                ...(input.timeRange?.trim()
                  ? { TimeRange: input.timeRange.trim() }
                  : {}),
                ...(input.authLevel === 1
                  ? { Filter: { AuthInfoLevel: 1 } }
                  : {}),
                ...(input.queryRewrite
                  ? { QueryControl: { QueryRewrite: true } }
                  : {}),
              }
            : {}),
        };
  return {
    edition,
    searchType,
    count,
    endpoint:
      input.endpoint?.trim() ||
      (edition === 'custom'
        ? 'https://open.feedcoopapi.com/search_api/web_search'
        : 'https://open.feedcoopapi.com/search_api/global_search'),
    headers: {
      Authorization: `Bearer ${input.apiKey.trim()}`,
      'Content-Type': 'application/json',
      ...(input.trafficTag?.trim()
        ? { 'X-Traffic-Tag': input.trafficTag.trim() }
        : {}),
    },
    body,
  };
}

export function normalizeDoubaoSearchResponse(
  payload: unknown,
): DoubaoSearchResponse {
  const root = recordValue(payload);
  const result = recordValue(root.Result);
  const metadata = recordValue(root.ResponseMetadata);
  const metadataError = recordValue(metadata.Error);
  const errorCode = Number(result.ErrorCode ?? metadataError.CodeN ?? 0);
  const errorMessage = stringValue(
    result.ErrorMsg || metadataError.Message,
  );
  if (!root.Result || !Number.isFinite(errorCode) || errorCode !== 0) {
    throw new Error(
      `Doubao search failed${
        Number.isFinite(errorCode) && errorCode !== 0
          ? ` (${errorCode})`
          : ''
      }: ${errorMessage || 'response has no valid result'}`,
    );
  }
  const documents = Array.isArray(result.Documents)
    ? result.Documents.flatMap((candidate, index): DoubaoSearchDocument[] => {
        const document = recordValue(candidate);
        const title = stringValue(document.Title);
        const url = validHttpUrl(stringValue(document.Url));
        if (!title || !url) return [];
        const snippets = Array.isArray(document.Snippet)
          ? document.Snippet.flatMap((snippet) => {
              const item = recordValue(snippet);
              return stringValue(item.Type).toLowerCase() === 'text'
                ? [stringValue(item.Text)].filter(Boolean)
                : [];
            })
          : [];
        const info = recordValue(document.DocumentInfo);
        const host = recordValue(document.HostInfo);
        return [
          {
            rank: Number.isFinite(Number(document.Rank))
              ? Number(document.Rank)
              : index,
            title,
            url,
            snippets,
            ...(stringValue(info.PublishTime)
              ? { publishTime: stringValue(info.PublishTime) }
              : {}),
            ...(stringValue(host.Hostname)
              ? { hostname: stringValue(host.Hostname) }
              : {}),
          },
        ];
      })
    : [];
  return {
    requestId: stringValue(metadata.RequestId),
    totalCount: Number.isFinite(Number(result.TotalDocCount))
      ? Number(result.TotalDocCount)
      : documents.length,
    documents,
  };
}
