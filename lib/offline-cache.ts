const DRIVER_HOME = '/driver/';
const OFFLINE_CACHE_NAME = 'asow-driver-offline';
const DOWNLOAD_CONCURRENCY = 3;

export const OFFLINE_PACK_VERSION = '2026-09-03.2';

export type OfflineDownloadProgress = {
  completed: number;
  total: number;
};

export function uniqueOfflineUrls(urls: readonly string[]) {
  return [...new Set(urls)];
}

export function extractDriverAssetUrls(html: string) {
  const urls = Array.from(html.matchAll(/(?:src|href)="([^"]+)"/g), (match) => match[1]);
  return uniqueOfflineUrls(urls.filter((url) => url.startsWith('/driver/_next/')));
}

function profileVersionMarker(profileId: string) {
  return `/driver/__offline/${encodeURIComponent(profileId)}/${OFFLINE_PACK_VERSION}`;
}

export async function areOfflineResourcesCached(urls: readonly string[]) {
  if (!('caches' in globalThis)) return false;
  const cache = await caches.open(OFFLINE_CACHE_NAME);
  const matches = await Promise.all(uniqueOfflineUrls(urls).map((url) => cache.match(url)));
  return matches.every(Boolean);
}

export async function isOfflineProfileCached(profileId: string, urls: readonly string[]) {
  if (!('caches' in globalThis)) return false;
  const cache = await caches.open(OFFLINE_CACHE_NAME);
  if (!(await cache.match(profileVersionMarker(profileId)))) return false;
  return areOfflineResourcesCached(urls);
}

export async function markOfflineProfiles(profileIds: readonly string[]) {
  const cache = await caches.open(OFFLINE_CACHE_NAME);
  await Promise.all(profileIds.map((profileId) => cache.put(
    profileVersionMarker(profileId),
    new Response(OFFLINE_PACK_VERSION, { headers: { 'Content-Type': 'text/plain' } }),
  )));
}

export async function downloadOfflineResources(
  audioUrls: readonly string[],
  onProgress: (progress: OfflineDownloadProgress) => void,
) {
  const pageResponse = await fetch(DRIVER_HOME, { cache: 'reload' });
  if (!pageResponse.ok) throw new Error(`离线页面下载失败：${pageResponse.status}`);
  const html = await pageResponse.clone().text();
  const urls = uniqueOfflineUrls([
    DRIVER_HOME,
    ...extractDriverAssetUrls(html),
    '/driver/favicon.svg',
    '/driver/og.png',
    ...audioUrls,
  ]);
  const cache = await caches.open(OFFLINE_CACHE_NAME);
  await cache.put(DRIVER_HOME, pageResponse);
  let cursor = 1;
  let completed = 1;
  onProgress({ completed, total: urls.length });

  const workers = Array.from({ length: Math.min(DOWNLOAD_CONCURRENCY, Math.max(0, urls.length - 1)) }, async () => {
    while (cursor < urls.length) {
      const index = cursor;
      cursor += 1;
      const url = urls[index];
      const response = await fetch(url, { cache: 'reload' });
      if (!response.ok) throw new Error(`离线资源下载失败：${url} (${response.status})`);
      await cache.put(url, response);
      completed += 1;
      onProgress({ completed, total: urls.length });
    }
  });
  await Promise.all(workers);
}

export async function clearOfflineResources() {
  if (!('caches' in globalThis)) return;
  await caches.delete(OFFLINE_CACHE_NAME);
}
