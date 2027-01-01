/*
 * HARE,HARE 업무 포털 — 정식(v2) 루트 서비스 워커
 * ------------------------------------------------------------
 * · 캐시 이름을 hare-ws-v2-root-v10 로 새로 시작합니다(2027-01-01 승인 계정 권한 변경 + 게시판별 열람 설정(root-v10): 게시판 관리 > 승인된 계정 권한 변경 드롭다운(직원·매니저·관리자) · 게시판 설정 탭 게시판별 열람 권한 표(전체 공개·직원 이상·매니저 이상·관리자 전용, 게시판 관리는 관리자 전용 고정) · shared/catalog/boardPermissions 실시간 동기화 · 권한 없는 메뉴 사이드바 숨김 + 주소 직접 진입 차단 안내 빌드).
 *   activate 시 기존 v1(구 포털) 캐시(hare-ws-v1)와 미리보기 캐시(hare-ws-v2-preview-*)를 자동 삭제합니다.
 *   (같은 도메인 harebakery-cmd.github.io 의 다른 앱 캐시는 건드리지 않도록 'hare-ws' 접두어만 정리)
 * · 범위: /hare-workspace/ 하위 정적 자산 (index.html, css, js, icons, manifest)
 *   전략: 네트워크 우선 → 성공 시 캐시에 저장 → 오프라인/실패 시 캐시 폴백.
 *   페이지 이동(navigate)이며 캐시에도 없으면 index.html 셸로 폴백합니다.
 * · /hare-workspace/v2/ 는 리다이렉트 페이지만 두므로 가로채지 않습니다.
 */
const CACHE_NAME = 'hare-ws-v2-root-v10';
const SCOPE_URL = new URL('./', self.location.href);
const SCOPE_PATH = SCOPE_URL.pathname; /* '/hare-workspace/' */

const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/theme.css',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './js/config.js',
  './js/util.js',
  './js/sites.js',
  './js/store.js',
  './js/products.js',
  './js/auth.js',
  './js/ingredients.js',
  './js/views/notice.js',
  './js/views/calendar.js',
  './js/views/order.js',
  './js/views/production.js',
  './js/views/dashboard.js',
  './js/views/placeholder.js',
  './js/views/admin.js',
  './js/views/origin.js',
  './js/views/showcard.js',
  './js/views/recipe.js',
  './js/views/new-product.js',
  './js/views/schedule.js',
  './js/views/contacts.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(PRECACHE.map((asset) => cache.add(asset).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key.indexOf('hare-ws') === 0)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf(SCOPE_PATH) !== 0) return;
  if (url.pathname.indexOf(SCOPE_PATH + 'v2/') === 0) return;

  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
      }
      return response;
    } catch (err) {
      const cached = await caches.match(request, { ignoreSearch: true });
      if (cached) return cached;
      if (request.mode === 'navigate') {
        const shell = await caches.match(SCOPE_URL.href + 'index.html') || await caches.match(SCOPE_URL.href);
        if (shell) return shell;
      }
      throw err;
    }
  })());
});
