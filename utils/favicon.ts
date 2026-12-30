/**
 * Builds an ordered list of candidate icon URLs for a given site URL or hostname.
 * Trying multiple sources ensures we find the site's real icon even if one
 * favicon service is blocked, slow, or missing an entry.
 */
const FAVICON_PROXY_HOSTS = [
  'www.google.com',
  'google.com',
  'gstatic.com',
  'icon.horse',
  'icons.duckduckgo.com',
];

export function isFaviconProxyUrl(src?: string): boolean {
  if (!src) return false;
  try {
    const parsed = new URL(src);
    return FAVICON_PROXY_HOSTS.some(
      (host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`)
    );
  } catch {
    return false;
  }
}

export function getSiteIconCandidates(rawUrl: string): string[] {
  const normalized = normalizeAppUrl(rawUrl);
  if (!normalized) return [];

  let parsed: URL;
  try {
    parsed = new URL(normalized.url);
  } catch {
    return [];
  }

  const hostname = parsed.hostname;
  const bareHostname = hostname.replace(/^www\./i, '');
  if (!bareHostname || !bareHostname.includes('.')) return [];

  const origin = parsed.origin;
  const encodedOrigin = encodeURIComponent(origin);
  const encodedHost = encodeURIComponent(bareHostname);

  const candidates = [
    // Direct high-resolution site & PWA icons first (avoids Google's generic 16x16 fallback)
    `${origin}/apple-touch-icon.png`,
    `${origin}/icon.svg`,
    `${origin}/pwa-192x192.png`,
    `${origin}/favicon.svg`,
    `${origin}/favicon.png`,
    `${origin}/favicon.ico`,
    // Third-party icon resolvers as fallbacks
    `https://icon.horse/icon/${encodedHost}`,
    `https://icons.duckduckgo.com/ip3/${encodedHost}.ico`,
    `https://www.google.com/s2/favicons?domain_url=${encodedOrigin}&sz=128`,
    `https://www.google.com/s2/favicons?domain=${encodedHost}&sz=128`,
    `https://${bareHostname}/favicon.ico`,
  ];

  // Deduplicate while preserving order
  return Array.from(new Set(candidates));
}

export function normalizeAppUrl(raw: string): { url: string; hostname: string; wasCleaned: boolean } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Clean common typing mistakes like spaces or repeated dots (e.g. "pacmazze.vercel..app")
  const cleanedRaw = trimmed
    .replace(/\s+/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+|\.+$/g, '');

  const candidate = /^https?:\/\//i.test(cleanedRaw) ? cleanedRaw : `https://${cleanedRaw}`;
  try {
    const parsed = new URL(candidate);
    const cleanedHost = parsed.hostname
      .replace(/\.{2,}/g, '.')
      .replace(/^\.+|\.+$/g, '');

    if (!cleanedHost || !cleanedHost.includes('.') || !/^[a-z0-9.-]+$/i.test(cleanedHost)) {
      return null;
    }

    parsed.hostname = cleanedHost;
    const bareHost = cleanedHost.replace(/^www\./i, '');
    const originalHostCandidate = trimmed.replace(/^https?:\/\//i, '').split(/[/?#]/)[0];
    const wasCleaned = originalHostCandidate.toLowerCase() !== cleanedHost.toLowerCase();

    return {
      url: parsed.href,
      hostname: bareHost,
      wasCleaned,
    };
  } catch {
    return null;
  }
}

export function suggestAppName(hostname: string): string {
  const clean = hostname.replace(/^www\./i, '');
  const parts = clean.split('.');
  const main =
    parts.length >= 3 && ['vercel', 'netlify', 'github', 'pages', 'web'].includes(parts[parts.length - 2].toLowerCase())
      ? parts[parts.length - 3]
      : parts.length >= 2
      ? parts[parts.length - 2]
      : parts[0];
  return main
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}
