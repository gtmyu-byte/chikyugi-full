// 地理の地球儀: 一度ネットで開いたら、次からは電波がなくても開けるようにする
const CACHE = 'globe-v1';
const WAIT = 3000; // 電波が弱いとき、これ以上待たずに保存してあるページを出す（ミリ秒）
const PAGE = './index.html';
const OTHERS = [
  './manifest.webmanifest',
  './icon.png',
  'https://cdnjs.cloudflare.com/ajax/libs/d3/7.9.0/d3.min.js',
  'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json/+esm',
  'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json/+esm',
];
const SAVE_FROM = ['cdnjs.cloudflare.com', 'cdn.jsdelivr.net', 'unpkg.com'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.add(PAGE); // ページ本体だけは必ず保存する
    await Promise.all(OTHERS.map(u => c.add(new Request(u, { mode: 'cors' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin && !SAVE_FROM.includes(url.hostname)) return;

  if (req.mode === 'navigate') {
    // ページ本体: ネットが使えれば新しいものを出して保存し直す。
    // 電波がない・弱いときは保存してあるものを出す。
    const net = fetch(req);
    e.waitUntil(net.then(res => {
      if (!res.ok) return;
      const copy = res.clone();
      return caches.open(CACHE).then(c => c.put(PAGE, copy));
    }).catch(() => {}));
    e.respondWith((async () => {
      const saved = await caches.match(PAGE);
      if (!saved) return net;
      return Promise.race([
        net.then(res => (res.ok ? res : saved), () => saved),
        new Promise(ok => setTimeout(() => ok(saved), WAIT)),
      ]);
    })());
    return;
  }

  // 部品と地図データ: 保存してあればそれを使い、なければ取りに行って保存する
  const done = (async () => {
    const hit = await caches.match(req, { ignoreVary: true });
    if (hit) return { res: hit };
    const res = await fetch(req);
    let saving;
    if (res.ok || res.type === 'opaque') {
      const copy = res.clone();
      saving = caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
    }
    return { res, saving };
  })();
  e.respondWith(done.then(x => x.res));
  e.waitUntil(done.then(x => x.saving, () => {}));
});
