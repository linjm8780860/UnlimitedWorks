export type WebSearchResult = {
  title: string;
  url: string;
  snippet: string;
};

function decodeHtml(value: string) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;|&ensp;|&emsp;/g, ' ')
    .replace(/&middot;/g, '\u00b7')
    .replace(/&hellip;/g, '\u2026')
    .replace(/&mdash;/g, '\u2014')
    .replace(/&ndash;/g, '\u2013')
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_match, decimal: string) =>
      String.fromCodePoint(Number.parseInt(decimal, 10)),
    );
}

function stripTags(value: string) {
  return decodeHtml(value.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeResultUrl(value: string) {
  const decoded = decodeHtml(value);
  try {
    const parsed = new URL(decoded, 'https://duckduckgo.com');
    const redirect = parsed.searchParams.get('uddg');
    const target = new URL(redirect || parsed.toString());
    return ['http:', 'https:'].includes(target.protocol)
      ? target.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

export function parseWebSearchResults(
  html: string,
  maxResults = 5,
): WebSearchResult[] {
  const results: WebSearchResult[] = [];
  const limit = Math.max(1, Math.min(10, maxResults));
  const bingBlocks = Array.from(
    html.matchAll(
      /<li[^>]+class="[^"]*\bb_algo\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi,
    ),
    (match) => match[1],
  );
  if (bingBlocks.length > 0) {
    for (const block of bingBlocks) {
      const link = block.match(
        /<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i,
      );
      if (!link) continue;
      const url = normalizeResultUrl(link[1]);
      const title = stripTags(link[2]);
      if (!url || !title) continue;
      const snippet = block.match(
        /<p[^>]+class="[^"]*b_lineclamp[^"]*"[^>]*>([\s\S]*?)<\/p>/i,
      );
      results.push({
        title,
        url,
        snippet: snippet ? stripTags(snippet[1]) : '',
      });
      if (results.length >= limit) break;
    }
    return results;
  }
  const links = Array.from(
    html.matchAll(
      /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi,
    ),
  );
  const snippets = Array.from(
    html.matchAll(
      /<a[^>]+class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/gi,
    ),
  );
  for (let index = 0; index < links.length; index += 1) {
    const link = links[index];
    const url = normalizeResultUrl(link[1]);
    const title = stripTags(link[2]);
    if (!url || !title) continue;
    results.push({
      title,
      url,
      snippet: snippets[index] ? stripTags(snippets[index][1]) : '',
    });
    if (results.length >= limit) break;
  }
  return results;
}
