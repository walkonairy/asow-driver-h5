import assert from 'node:assert/strict';
import test from 'node:test';
import {
  areOfflineResourcesCached,
  clearOfflineResources,
  downloadOfflineResources,
  extractDriverAssetUrls,
  isOfflineProfileCached,
  markOfflineProfiles,
  uniqueOfflineUrls,
} from '../lib/offline-cache.ts';

test('离线页面只收集 driver 下生成的静态资源', () => {
  const html = `
    <link href="/driver/_next/app.css" rel="stylesheet">
    <script src="/driver/_next/app.js"></script>
    <script src="/driver/_next/app.js"></script>
    <script src="/_next/root-app.js"></script>
    <img src="https://example.com/external.png">
  `;

  assert.deepEqual(extractDriverAssetUrls(html), ['/driver/_next/app.css', '/driver/_next/app.js']);
});

test('离线资源列表保持顺序并去重', () => {
  assert.deepEqual(uniqueOfflineUrls(['/driver/a.wav', '/driver/b.wav', '/driver/a.wav']), [
    '/driver/a.wav',
    '/driver/b.wav',
  ]);
});

test('下载声浪时保存页面、静态资源和音频，并记录车型版本', async () => {
  const originalCaches = globalThis.caches;
  const originalFetch = globalThis.fetch;
  const stored = new Map();
  const fetched = [];
  const requestKey = (request) => {
    if (typeof request !== 'string') throw new TypeError('Expected a relative URL string');
    return request;
  };
  const cache = {
    async match(request) {
      return stored.get(requestKey(request));
    },
    async put(request, response) {
      stored.set(requestKey(request), response.clone());
    },
  };
  globalThis.caches = {
    async open() {
      return cache;
    },
    async delete() {
      stored.clear();
      return true;
    },
  };
  globalThis.fetch = async (request) => {
    const url = requestKey(request);
    fetched.push(url);
    if (url === '/driver/') {
      return new Response('<link href="/driver/_next/app.css"><script src="/driver/_next/app.js"></script>');
    }
    return new Response(`asset:${url}`);
  };

  try {
    const progress = [];
    await downloadOfflineResources(['/driver/audio/engine.wav'], (value) => progress.push(value));
    await markOfflineProfiles(['engine']);

    assert.deepEqual(new Set(fetched), new Set([
      '/driver/',
      '/driver/_next/app.css',
      '/driver/_next/app.js',
      '/driver/favicon.svg',
      '/driver/og.png',
      '/driver/audio/engine.wav',
    ]));
    assert.deepEqual(progress.at(-1), { completed: 6, total: 6 });
    assert.equal(await areOfflineResourcesCached(['/driver/', '/driver/audio/engine.wav']), true);
    assert.equal(await isOfflineProfileCached('engine', ['/driver/audio/engine.wav']), true);

    await clearOfflineResources();
    assert.equal(stored.size, 0);
  } finally {
    globalThis.caches = originalCaches;
    globalThis.fetch = originalFetch;
  }
});
