/* 抽抽乐 Service Worker：缓存应用外壳实现离线可用，并满足 Chrome/Edge 的 PWA 可安装条件 */
const CACHE = "chouchoule-v3";
const PAGE = "./index.html";
const ASSETS = [PAGE, "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // 只接管本站、不带查询串的请求；外部图片等其他请求一律直接放行，也不写入缓存
  if (url.origin !== self.location.origin || url.search) return;
  if (req.mode === "navigate") { e.respondWith(servePage(e)); return; }
  e.respondWith(serveAsset(req));
});
// 页面：先立即返回缓存版本，后台向服务器核对；线上有更新时写入缓存并通知页面提示刷新
async function servePage(e) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(PAGE);
  const network = fetch(e.request, { cache: "no-cache" })
    .then(async (res) => {
      if (res.ok) {
        await cache.put(PAGE, res.clone());
        if (cached && (await res.clone().text()) !== (await cached.clone().text())) notifyClients();
      }
      return res;
    })
    .catch(() => null);
  e.waitUntil(network);
  return cached || network;
}
// 其他文件：缓存优先；只缓存成功的同站响应，避免把一次 404/500 永久缓存
async function serveAsset(req) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(req);
  if (cached) return cached;
  const res = await fetch(req);
  if (res.ok && res.type === "basic") await cache.put(req, res.clone());
  return res;
}
async function notifyClients() {
  const clients = await self.clients.matchAll({ type: "window" });
  clients.forEach((c) => c.postMessage({ type: "updated" }));
}
