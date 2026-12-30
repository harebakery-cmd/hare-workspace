/*
 * 대시보드 — 기본 첫 화면
 * ------------------------------------------------------------
 * v1 대시보드의 요약 감성을 화이트/다크 카드 UI로 정리했습니다.
 * 확정 카드 배치(데스크톱 2열 · 모바일 1열 세로 스택):
 *  1줄: 캘린더 | 공지사항
 *  2줄: 오늘의 발주 요약 (전체 폭 · 매장 6곳 미니 카드)
 *  3줄: 생산일지 요약 | 원산지 현황
 *  - 오늘의 발주 요약(발주표 상단 KPI를 이곳으로 이동) + 매장 6곳 미니 카드
 *  - 캘린더(월별 미니 달력 · 오늘 알약 강조 · 날짜 선택 · 일정 점 표시 · 하단 선택일 건수)
 *  - 생산일지 요약 (새 경로가 비어 있으면 예전 생산일지 DB 안내 유지)
 *  - 다중 원산지 현황(원산지 버전 관리 제품 수) → 원산지(원라벨 관리)
 *  - 공지사항 최신 3건
 *
 * 읽기 전용으로만 불러오며 운영 DB에는 쓰지 않습니다.
 * 실패·비로그인 상태에서도 오류 없이 깔끔한 빈 상태를 표시합니다.
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util;
  var store = WS.store;
  var auth = WS.auth;
  var cfg = WS.config;
  var productsLayer = WS.products;
  var esc = util.esc;

  var NOTICE_LIMIT = 3;
  var CAL_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
  /* 예전 생산일지 저장소(production-log-27c8f) — 새 경로가 비어 있을 때 오늘 기록·분류를 읽기 전용으로 불러온다 */
  var LEGACY = (cfg.extraFirebase && cfg.extraFirebase.productionLogLegacy) || {};
  var LEGACY_DB_URL = LEGACY.databaseURL || 'https://production-log-27c8f-default-rtdb.asia-southeast1.firebasedatabase.app';
  var LEGACY_BASE = LEGACY_DB_URL + '/data';

  function fetchJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function fmtInt(n) {
    var num = Math.round(Number(n) || 0);
    return String(num).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function isObject(v) {
    return !!(v && typeof v === 'object' && !Array.isArray(v));
  }

  function shiftDate(dateStr, delta) {
    if (!util.isValidDateString(dateStr)) return util.todayKST();
    var parts = dateStr.split('-');
    var d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + Number(delta || 0)));
    return d.getUTCFullYear() + '-' + util.pad2(d.getUTCMonth() + 1) + '-' + util.pad2(d.getUTCDate());
  }

  function statusClass(kind) {
    return kind === 'ok' ? 'is-ok' : kind === 'warn' ? 'is-warn' : kind === 'accent' ? 'is-accent' : kind === 'danger' ? 'is-danger' : '';
  }

  function orderHelpers() {
    return (WS.views && WS.views.order && WS.views.order.helpers) || null;
  }

  function productionHelpers() {
    return (WS.views && WS.views.production && WS.views.production.helpers) || null;
  }

  /* ---------------- 순수 요약 헬퍼 ---------------- */

  /*
   * savedAt(ISO 문자열 또는 ms 숫자) → KST 표시 문자열.
   * 오늘이면 'HH:mm', 다른 날이면 'MM.DD HH:mm' (파싱 불가면 빈 문자열)
   */
  function formatSavedStamp(savedAt, today) {
    if (savedAt === null || savedAt === undefined || savedAt === '') return '';
    var d;
    if (typeof savedAt === 'number') {
      d = new Date(savedAt);
    } else {
      var s = String(savedAt).trim();
      d = /^\d+$/.test(s) ? new Date(Number(s)) : new Date(s);
    }
    if (isNaN(d.getTime())) return '';
    var kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
    var y = kst.getUTCFullYear();
    var mo = util.pad2(kst.getUTCMonth() + 1);
    var da = util.pad2(kst.getUTCDate());
    var hh = util.pad2(kst.getUTCHours());
    var mm = util.pad2(kst.getUTCMinutes());
    var dateStr = y + '-' + mo + '-' + da;
    var todayStr = today || util.todayKST();
    if (dateStr === todayStr) return hh + ':' + mm;
    return mo + '.' + da + ' ' + hh + ':' + mm;
  }

  /*
   * 둔곡점 요약 기준: 둔곡점은 타지점에서 받는 품목(전지점 발주표에서 타지점과 함께 발주되는 품목)만
   * 대시보드 '오늘의 발주 요약'에 집계합니다. storeIds 가 ['dungok'] 뿐인 자체 생산품은 제외합니다.
   *   조건: 활성 · 발주표 표시 · 둔곡점 숨김 아님 · storeIds 에 dungok 과 다른 지점이 모두 포함
   */
  function isDungokSharedProduct(p, otherStoreIds) {
    if (!p || !Array.isArray(p.storeIds)) return false;
    if (p.active === false || p.orderListed === false) return false;
    if (p.storeIds.indexOf('dungok') < 0) return false;
    if (Array.isArray(p.hiddenStoreIds) && p.hiddenStoreIds.indexOf('dungok') >= 0) return false;
    return p.storeIds.some(function (id) { return id !== 'dungok' && otherStoreIds.indexOf(id) >= 0; });
  }

  /*
   * summarizeOrders(catalogRaw, dayNode)
   * catalogRaw: shared/catalog 값 · dayNode: shared/orders/{YYYY-MM-DD}
   * 반환: { stores:[{id,name,qty,hasInput,saved,savedAt,authorName}], storeCount, filledStores, total, orderableCount }
   *   · saved(등록 여부) = 해당 지점 발주 레코드 존재. 단, 둔곡점은 타지점 공통(둔곡 공급) 품목에
   *     실제 발주 수량이 있을 때만 등록으로 봅니다. 둔곡 자체생산 품목(storeIds ['dungok'] 전용)만 있는
   *     레코드는 미입력으로 처리합니다.
   *   · total/orderableCount 는 데이터 호환을 위해 계산해 두며 카드 UI에는 표시하지 않습니다.
   */
  function summarizeOrders(catalogRaw, dayNode) {
    var oh = orderHelpers();
    var cat = oh ? oh.normalizeCatalog(catalogRaw) : { stores: (cfg.stores || []).slice(), products: [], orderCategories: [] };
    var parsed = oh ? oh.parseDateRecords(dayNode) : { orders: {}, authors: {} };
    var products = cat.products || [];
    var stores = (cat.stores && cat.stores.length ? cat.stores : (cfg.stores || [])).slice();
    var total = 0;
    var filled = 0;
    var otherStoreIds = stores.map(function (s) { return s.id; }).filter(function (id) { return id !== 'dungok'; });
    var productById = {};
    products.forEach(function (p) { if (p && p.id) productById[p.id] = p; });

    var storeCards = stores.map(function (s) {
      var rows = (parsed.orders && parsed.orders[s.id]) || {};
      var isDungok = s.id === 'dungok';
      var qty = 0;
      Object.keys(rows).forEach(function (pid) {
        var n = Number(rows[pid]);
        if (!(isFinite(n) && n > 0)) return;
        if (isDungok && !isDungokSharedProduct(productById[pid], otherStoreIds)) return;
        qty += Math.floor(n);
      });
      total += qty;
      var author = (parsed.authors && parsed.authors[s.id]) || null;
      var savedAt = author && author.savedAt ? author.savedAt : '';
      var authorName = author ? (author.displayName || '') : '';
      var registered = isDungok ? (qty > 0 && !!savedAt) : !!savedAt;
      var hasInput = qty > 0;
      if (registered) filled++;
      return {
        id: s.id,
        name: s.name || s.id,
        qty: qty,
        hasInput: hasInput,
        saved: registered,
        savedAt: registered ? savedAt : '',
        authorName: registered ? authorName : ''
      };
    });

    /* 발주 가능 품목: 활성·발주표 표시 제품 중 6개 매장 중 한 곳 이상에서 숨김 없이 입력 가능한 제품 */
    var orderableCount = 0;
    if (products.length) {
      products.forEach(function (p) {
        if (!p || typeof p.id !== 'string') return;
        if (p.active === false || p.orderListed === false) return;
        if (!Array.isArray(p.storeIds)) return;
        for (var i = 0; i < stores.length; i++) {
          var sid = stores[i].id;
          if (p.storeIds.indexOf(sid) < 0) continue;
          if (oh && oh.isHiddenFor(p, sid)) continue;
          orderableCount++;
          return;
        }
      });
    }

    return {
      stores: storeCards,
      storeCount: stores.length,
      filledStores: filled,
      total: total,
      orderableCount: orderableCount
    };
  }

  /*
   * summarizeProduction(rawData, today, legacy)
   * rawData: shared/productionDiary/data 값 · legacy: { catData, inputData:{today:dayTree}, records } (예전 DB 읽기 전용)
   * 새 경로가 비어 있으면 legacy로 오늘의 분류별 등록 현황을 요약한다.
   *   · 상단: 입력 완료(오늘 저장 기록 있음) 분류 x / 분류 수 (빈 중복 분류 제외 기준)
   *   · 분류별: records에서 오늘(KST) + 해당 분류(cat)의 가장 최신 ts 타임스탬프를 매칭
   *     status: 'done'(등록 완료 + HH:mm) | 'typing'(수량은 있고 저장 전) | 'none'(미입력 · 아직 입력 전)
   */
  function summarizeProduction(rawData, today, legacy) {
    var ph = productionHelpers();
    var dateKey = today || util.todayKST();
    var empty = {
      hasData: false, hasNewData: false, source: 'none', total: 0, itemCount: 0, savedDays: 0,
      date: dateKey, categories: [], doneCount: 0, catCount: 0, inputCount: 0
    };
    if (!ph) return empty;
    var hasNew = ph.hasProdData(rawData);
    var srcRaw = null, source = 'none';
    if (hasNew) { srcRaw = rawData; source = 'new'; }
    else if (isObject(legacy) && (isObject(legacy.catData) || isObject(legacy.inputData) || Array.isArray(legacy.records))) {
      srcRaw = legacy; source = 'legacy';
    }
    if (!srcRaw) return empty;

    var data = ph.normalizeProdData(srcRaw);
    var inputData = data.inputData || {};
    var dayTree = isObject(inputData[dateKey]) ? inputData[dateKey] : {};
    var flowCtx = { flowConfig: data.flowConfig, itemFlows: data.itemFlows };
    var cats = ph.getCategories(data.catData, inputData);
    var recs = Array.isArray(data.records) ? data.records : [];
    var latestByCat = {};
    recs.forEach(function (r) {
      if (!r || String(r.date || '') !== dateKey || !r.cat) return;
      var ts = Number(r.ts) || 0;
      if (ts <= 0) return;
      if (!latestByCat[r.cat] || ts > latestByCat[r.cat]) latestByCat[r.cat] = ts;
    });

    var total = 0, itemCount = 0, doneCount = 0, inputCount = 0;
    var categories = cats.map(function (cat) {
      var stats = ph.computeCategoryStats(data.catData, dayTree, cat, dateKey, flowCtx);
      var qty = stats.total;
      var hasInput = stats.filled > 0;
      var savedAt = latestByCat[cat] || 0;
      var saved = savedAt > 0;
      var stamp = saved ? formatSavedStamp(savedAt, dateKey) : '';
      var status = saved ? 'done' : (hasInput ? 'typing' : 'none');
      total += qty;
      itemCount += stats.filled;
      if (saved) doneCount++;
      if (hasInput) inputCount++;
      return {
        cat: cat,
        label: (ph.getCatDisplayLabel ? ph.getCatDisplayLabel(cat) : cat),
        qty: qty,
        filled: stats.filled,
        itemCount: stats.itemCount,
        hasInput: hasInput,
        saved: saved,
        savedAt: saved ? savedAt : '',
        stamp: stamp,
        status: status
      };
    });

    return {
      hasData: true,
      hasNewData: hasNew,
      source: source,
      total: total,
      itemCount: itemCount,
      savedDays: data.savedDays,
      date: dateKey,
      categories: categories,
      catCount: cats.length,
      doneCount: doneCount,
      inputCount: inputCount
    };
  }

  /* ---------------- 미니 월별 달력 헬퍼 ---------------- */

  /* 일정 목록 → { 'YYYY-MM-DD': 건수 } */
  function eventsByDate(rows) {
    var map = {};
    (rows || []).forEach(function (e) {
      if (e && util.isValidDateString(e.date)) map[e.date] = (map[e.date] || 0) + 1;
    });
    return map;
  }

  function eventsOnDate(rows, date) {
    return (rows || []).filter(function (e) { return e && e.date === date; }).sort(function (a, b) {
      return String(a.time || '99:99').localeCompare(String(b.time || '99:99')) ||
        String(a.title || '').localeCompare(String(b.title || ''), 'ko');
    });
  }

  /*
   * miniCalendarCells('2026-12') → 7열 격자용 셀 배열
   * 앞뒤 빈칸(null)을 채워 마지막 주를 7칸으로 맞춥니다 (2026-12: 앞 2칸 + 31일 + 뒤 2칸 = 35칸 = 5줄).
   */
  function miniCalendarCells(ym) {
    var first = util.firstWeekday(ym);
    var total = util.daysInMonth(ym);
    var cells = [];
    var i;
    for (i = 0; i < first; i++) cells.push(null);
    for (i = 1; i <= total; i++) cells.push({ day: i, date: ym + '-' + util.pad2(i) });
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }

  /* 'YYYY-MM-DD' → 'YYYY.MM.DD' (달력 하단 표시) */
  function calDateLabel(dateStr) {
    return util.isValidDateString(dateStr) ? String(dateStr).replace(/-/g, '.') : '';
  }

  /*
   * 미니 달력 상태 전이 (달력 카드 클릭 → 다음 상태)
   * action: 'prev' | 'next' | 'today' | 'select:YYYY-MM-DD'
   * 반환: { viewMonth: 'YYYY-MM', selected: 'YYYY-MM-DD' }
   */
  function miniCalNext(cur, action, today) {
    var todayStr = util.isValidDateString(today) ? today : util.todayKST();
    var c = cur || {};
    var next = {
      viewMonth: /^\d{4}-\d{2}$/.test(String(c.viewMonth || '')) ? c.viewMonth : todayStr.slice(0, 7),
      selected: util.isValidDateString(c.selected) ? c.selected : todayStr
    };
    var act = String(action || '');
    if (act === 'prev') next.viewMonth = util.shiftMonth(next.viewMonth, -1);
    else if (act === 'next') next.viewMonth = util.shiftMonth(next.viewMonth, 1);
    else if (act === 'today') {
      next.viewMonth = todayStr.slice(0, 7);
      next.selected = todayStr;
    } else if (act.indexOf('select:') === 0) {
      var picked = act.slice(7);
      if (util.isValidDateString(picked)) next.selected = picked;
    }
    return next;
  }

  /* 최신 공지 limit건 (수정/작성 시각 내림차순) */
  function latestNotices(rows, limit) {
    var max = typeof limit === 'number' ? limit : NOTICE_LIMIT;
    return (rows || []).filter(function (r) { return r && r.title; }).slice().sort(function (a, b) {
      return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
    }).slice(0, max);
  }

  function summarizeOrigin(index) {
    var groups = (index && index.originGroups) || [];
    var products = (index && index.canonicalProducts) || [];
    var raw = (index && index.products) || [];
    return { multiCount: groups.length, productCount: products.length, rawCount: raw.length };
  }

  /* ---------------- 카드 HTML ---------------- */

  function orderSummaryHtml(summary, opts) {
    var o = opts || {};
    var today = o.today || util.todayKST();
    var head =
      '<div class="dash-card-head">' +
        '<div>' +
          '<span class="eyebrow">TODAY · ORDER</span>' +
          '<h3>오늘의 발주 요약</h3>' +
          '<p class="hint">' + esc(util.formatDateLong(today)) + ' 기준 · 매장 카드를 누르면 해당 매장 발주표로 이동합니다.</p>' +
        '</div>' +
        '<a class="link-quiet dash-link" href="#/order">전체 발주 현황 →</a>' +
      '</div>';
    if (o.loading) return head + '<div class="empty dash-empty">오늘의 발주 현황을 불러오는 중입니다…</div>';
    if (o.error) return head + '<div class="empty dash-empty">' + esc(o.error) + '</div>';

    var s = summary || { stores: [], storeCount: 0, filledStores: 0 };
    /* 상단 요약은 '입력 완료 매장 x / 6곳' 하나만 유지 (총 발주 수량 · 발주 가능 품목 KPI 삭제) */
    var kpis =
      '<div class="dash-order-progress">' +
        '<span class="dash-kpi-label">입력 완료 매장</span>' +
        '<strong class="dash-kpi-value">' + s.filledStores + '<small> / ' + s.storeCount + '곳</small></strong>' +
      '</div>';

    var todayStr = today || util.todayKST();
    var storeCards = (s.stores || []).map(function (st) {
      /* 둔곡점 카드는 전지점 발주표 내 둔곡점 입력(#/order?store=dungok)으로 연결 */
      var href = st.id === 'dungok' ? '#/order?store=dungok' : '#/order?store=' + encodeURIComponent(st.id);
      var registered = !!st.saved;
      var kind = registered ? 'ok' : 'muted';
      var label = registered ? '입력 완료' : '미입력';
      var cls = statusClass(kind);
      var stamp = registered ? formatSavedStamp(st.savedAt, todayStr) : '';
      var bodyText = registered ? (stamp || '등록됨') : '아직 입력 전';
      var meta = registered && st.authorName ? st.authorName : '';
      return '<a class="dash-store' + (registered ? ' is-filled' : '') + '" href="' + esc(href) + '" data-store="' + esc(st.id) + '" title="' + esc(st.name) + ' 발주표 열기">' +
        '<span class="dash-store-top">' +
          '<strong>' + esc(st.name) + '</strong>' +
          '<span class="status-badge ' + cls + '"><span class="status-dot ' + cls + '"></span>' + label + '</span>' +
        '</span>' +
        '<span class="dash-store-time">' + esc(bodyText) + '</span>' +
        (meta ? '<span class="dash-store-meta">' + esc(meta) + '</span>' : '') +
      '</a>';
    }).join('');

    return head + kpis + '<div class="dash-store-grid">' + storeCards + '</div>';
  }

  function productionSummaryHtml(sum, opts) {
    var o = opts || {};
    var today = o.today || util.todayKST();
    var head =
      '<div class="dash-card-head">' +
        '<div>' +
          '<span class="eyebrow">TODAY · PRODUCTION</span>' +
          '<h3>생산일지 요약</h3>' +
          '<p class="hint">' + esc(util.formatDateLong(today)) + ' 기준 · 분류 카드를 누르면 해당 분류 생산일지로 이동합니다.</p>' +
        '</div>' +
        '<a class="link-quiet dash-link" href="#/production">생산일지 →</a>' +
      '</div>';
    if (o.loading) return head + '<div class="empty dash-empty">생산일지를 불러오는 중입니다…</div>';
    if (o.error) return head + '<div class="empty dash-empty">' + esc(o.error) + '</div>';

    var s = sum || { hasData: false };
    if (!s.hasData) {
      return head +
        '<div class="dash-prod-empty">' +
          '<p class="dash-note">새 생산일지 경로가 아직 비어 있어 <strong>예전 생산일지 DB</strong> 기록을 사용 중입니다.</p>' +
          '<p class="hint">오늘 생산 합계는 생산일지 화면에서 확인할 수 있습니다.</p>' +
          '<a class="btn btn-sm" href="#/production">생산일지 열기</a>' +
        '</div>';
    }

    var kpis =
      '<div class="dash-order-progress">' +
        '<span class="dash-kpi-label">입력 완료 분류</span>' +
        '<strong class="dash-kpi-value">' + (s.doneCount || 0) + '<small> / ' + (s.catCount || 0) + '분류</small></strong>' +
      '</div>';

    var cards = (s.categories || []).map(function (c) {
      var kind = c.status === 'done' ? 'ok' : c.status === 'typing' ? 'warn' : 'muted';
      var label = c.status === 'done' ? '등록 완료' : c.status === 'typing' ? '입력 중' : '미입력';
      var cls = statusClass(kind);
      var bodyText = c.status === 'done'
        ? (c.stamp || '등록됨')
        : c.status === 'typing'
          ? ('저장 전 · ' + fmtInt(c.qty) + '개')
          : '아직 입력 전';
      var href = '#/production?cat=' + encodeURIComponent(c.cat);
      return '<a class="dash-prod-chip' + (c.status === 'done' ? ' is-filled' : '') + '" href="' + esc(href) + '" data-cat="' + esc(c.cat) + '" title="' + esc(c.label) + ' 생산일지 열기">' +
        '<strong class="dash-prod-name">' + esc(c.label) + '</strong>' +
        '<span class="dash-prod-meta">' +
          '<span class="status-badge ' + cls + '"><span class="status-dot ' + cls + '"></span>' + esc(label) + '</span>' +
          '<span class="dash-store-time">' + esc(bodyText) + '</span>' +
        '</span>' +
      '</a>';
    }).join('');

    return head + kpis + '<div class="dash-prod-grid">' + cards + '</div>';
  }

  function originSummaryHtml(sum) {
    var s = sum || { multiCount: 0, productCount: 0 };
    return '<div class="dash-card-head">' +
        '<div>' +
          '<span class="eyebrow">ORIGIN · LABEL</span>' +
          '<h3>원산지 현황</h3>' +
        '</div>' +
        '<a class="link-quiet dash-link" href="#/origin">원산지 관리 →</a>' +
      '</div>' +
      '<a class="dash-origin-link" href="#/origin">' +
        '<span class="dash-origin-count">' + fmtInt(s.multiCount) + '<small> 개</small></span>' +
        '<span class="dash-origin-label">다중 원산지 관리 제품</span>' +
        '<span class="hint">전체 ' + fmtInt(s.productCount) + '개 대표 제품 중 원산지 버전이 여러 개인 제품입니다.</span>' +
      '</a>';
  }

  /* 공지 본문(HTML/평문 모두)에서 태그를 제거한 plain-text (대시보드 미리보기 전용) */
  function stripNoticeHtml(value) {
    var s = String(value === null || value === undefined ? '' : value);
    s = s.replace(/<!--[\s\S]*?-->/g, '');
    var paired = ['script', 'style', 'iframe', 'object', 'template', 'svg', 'math', 'noscript', 'textarea', 'select', 'form'];
    for (var pass = 0; pass < 2; pass++) {
      for (var i = 0; i < paired.length; i++) {
        s = s.replace(new RegExp('<' + paired[i] + '\\b[^>]*>[\\s\\S]*?<\\/' + paired[i] + '\\s*>', 'gi'), '');
      }
    }
    s = s.replace(/<\s*br\s*\/?\s*>/gi, ' ');
    s = s.replace(/<[^>]*>/g, ' ');
    s = s.replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&amp;/gi, '&');
    return s.replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
  }

  function noticeExcerpt(item, max) {
    if (!item || !item.body) return '';
    var plain = stripNoticeHtml(item.body);
    var limit = typeof max === 'number' ? max : 70;
    if (plain.length <= limit) return plain;
    return plain.slice(0, limit) + '…';
  }

  function noticeSummaryHtml(rows, opts) {
    var o = opts || {};
    var head =
      '<div class="dash-card-head">' +
        '<div>' +
          '<span class="eyebrow">NOTICE</span>' +
          '<h3>공지사항</h3>' +
        '</div>' +
      '</div>';
    var foot = '<div class="dash-card-foot"><a class="link-quiet dash-foot-link" href="#/notice">전체 보기 →</a></div>';
    if (o.loading) return head + '<div class="empty dash-empty">공지사항을 불러오는 중입니다…</div>' + foot;
    if (o.error) return head + '<div class="empty dash-empty">' + esc(o.error) + '</div>' + foot;
    var list = latestNotices(rows, NOTICE_LIMIT);
    if (!list.length) return head + '<div class="empty dash-empty">등록된 공지사항이 없습니다.</div>' + foot;
    return head + '<div class="dash-list">' + list.map(function (item) {
      var excerpt = noticeExcerpt(item, 70);
      return '<a class="dash-list-item" href="#/notice">' +
        '<span class="dash-item-title">' + esc(item.title) + '</span>' +
        (excerpt ? '<span class="dash-item-excerpt">' + esc(excerpt) + '</span>' : '') +
        '<span class="dash-item-meta">' + esc(item.authorName || '계정 사용자') + ' · ' + esc(util.formatDateTime(item.updatedAt || item.createdAt)) + '</span>' +
      '</a>';
    }).join('') + '</div>' + foot;
  }

  /*
   * 미니 월별 달력 카드 HTML
   * opts: { today:'YYYY-MM-DD', viewMonth:'YYYY-MM', selected:'YYYY-MM-DD', loading:bool, error:string }
   */
  function calendarSummaryHtml(rows, opts) {
    var o = opts || {};
    var today = util.isValidDateString(o.today) ? o.today : util.todayKST();
    var viewMonth = /^\d{4}-\d{2}$/.test(String(o.viewMonth || '')) ? o.viewMonth : today.slice(0, 7);
    var selected = util.isValidDateString(o.selected) ? o.selected : today;
    var counts = eventsByDate(rows);
    var selectedCount = counts[selected] || 0;

    var head =
      '<div class="dash-card-head dash-cal-head">' +
        '<div>' +
          '<span class="eyebrow dash-cal-eyebrow">01 · CALENDAR</span>' +
          '<h3 class="dash-cal-title">' + esc(util.formatMonthTitle(viewMonth)) + '</h3>' +
        '</div>' +
        '<div class="dash-cal-nav" role="group" aria-label="달력 이동">' +
          '<button type="button" class="dash-cal-navbtn" data-cal-nav="prev" aria-label="이전 달">‹</button>' +
          '<button type="button" class="dash-cal-navbtn dash-cal-today-btn" data-cal-nav="today">오늘</button>' +
          '<button type="button" class="dash-cal-navbtn" data-cal-nav="next" aria-label="다음 달">›</button>' +
        '</div>' +
      '</div>';

    if (o.error) return head + '<div class="empty dash-empty">' + esc(o.error) + '</div>';

    var cells = miniCalendarCells(viewMonth).map(function (cell) {
      if (!cell) return '<span class="dash-cal-blank" aria-hidden="true"></span>';
      var count = counts[cell.date] || 0;
      var cls = 'dash-cal-day';
      if (cell.date === today) cls += ' is-today';
      if (cell.date === selected) cls += ' is-selected';
      if (count) cls += ' has-events';
      var label = util.formatDateLong(cell.date) + (count ? ' · 일정 ' + count + '건' : '');
      return '<button type="button" class="' + cls + '" data-cal-date="' + cell.date + '" aria-label="' + esc(label) + '" aria-pressed="' + (cell.date === selected ? 'true' : 'false') + '">' +
        '<span class="dash-cal-num">' + cell.day + '</span>' +
        (count ? '<span class="dash-cal-dot" aria-hidden="true"></span>' : '') +
      '</button>';
    }).join('');

    var weekdays = CAL_WEEKDAYS.map(function (w) {
      return '<span>' + w + '</span>';
    }).join('');

    var statusText = o.loading
      ? (calDateLabel(selected) + ' · 일정 불러오는 중…')
      : (calDateLabel(selected) + ' · 일정 ' + selectedCount + '건');

    return head +
      '<div class="dash-cal-weekdays" aria-hidden="true">' + weekdays + '</div>' +
      '<div class="dash-cal-grid">' + cells + '</div>' +
      '<div class="dash-cal-foot">' +
        '<span class="dash-cal-status">' + esc(statusText) + '</span>' +
        '<a class="dash-cal-more" href="#/calendar">캘린더 보기 →</a>' +
      '</div>';
  }

  function friendlyError(err, fallback) {
    var code = err && err.code ? String(err.code) : '';
    if (code.indexOf('PERMISSION_DENIED') >= 0) return '로그인 후 확인할 수 있습니다.';
    return (fallback || '불러오지 못했습니다.') + (err && err.message ? ' ' + err.message : '');
  }

  /* ---------------- 뷰 ---------------- */

  function mount(container) {
    var today = util.todayKST();
    var account = auth.getAccount();
    var who = account ? (account.displayName || account.name || account.id) : '';
    var greeting = who ? ('안녕하세요, ' + who + '님') : '안녕하세요';

    var state = {
      today: today,
      destroyed: false,
      cal: { viewMonth: today.slice(0, 7), selected: today },
      catalog: { loading: true, error: '', raw: null, index: null },
      orders: { loading: true, error: '', raw: null },
      production: { loading: true, error: '', raw: null, legacy: null, legacyLoading: false, legacyError: '' },
      notices: { loading: true, error: '', rows: [] },
      events: { loading: true, error: '', rows: [] }
    };

    container.innerHTML =
      '<div class="page-head dash-head">' +
        '<div>' +
          '<span class="eyebrow">HARE,HARE · WORKSPACE</span>' +
          '<h2>' + esc(greeting) + '</h2>' +
          '<p>' + esc(util.formatDateLong(today)) + ' · 오늘의 매장 운영 현황을 한눈에 확인하세요.</p>' +
        '</div>' +
      '</div>' +
      '<div class="dash-grid">' +
        '<section class="card dash-card" id="dash-calendar" aria-live="polite"></section>' +
        '<section class="card dash-card" id="dash-notice" aria-live="polite"></section>' +
        '<section class="card dash-card" id="dash-orders" aria-live="polite"></section>' +
        '<section class="card dash-card" id="dash-production" aria-live="polite"></section>' +
        '<section class="card dash-card" id="dash-origin" aria-live="polite"></section>' +
      '</div>';

    var orderHost = container.querySelector('#dash-orders');
    var prodHost = container.querySelector('#dash-production');
    var originHost = container.querySelector('#dash-origin');
    var noticeHost = container.querySelector('#dash-notice');
    var calHost = container.querySelector('#dash-calendar');

    function renderOrder() {
      if (!orderHost || state.destroyed) return;
      var loading = state.catalog.loading || state.orders.loading;
      var err = state.catalog.error || state.orders.error || '';
      var summary = (!loading && !err) ? summarizeOrders(state.catalog.raw, state.orders.raw) : null;
      orderHost.innerHTML = orderSummaryHtml(summary, { loading: loading, error: err, today: state.today });
    }

    function renderProduction() {
      if (!prodHost || state.destroyed) return;
      var p = state.production;
      var summary = null;
      var loading = p.loading;
      var error = p.error || '';
      if (!loading && !error) {
        summary = summarizeProduction(p.raw, state.today, p.legacy);
        if (!summary.hasData && p.legacyLoading) loading = true;
      }
      prodHost.innerHTML = productionSummaryHtml(summary, {
        loading: loading,
        error: error,
        today: state.today
      });
    }

    /* 새 저장소가 비어 있으면 예전 생산일지 DB(production-log-27c8f)의 분류·오늘 기록·오늘 입력을 읽기 전용 GET으로 불러온다 */
    var legacyRequested = false;
    function ensureLegacyProduction() {
      if (legacyRequested || state.destroyed) return;
      legacyRequested = true;
      state.production.legacyLoading = true;
      state.production.legacyError = '';
      renderProduction();
      var encDay = encodeURIComponent(state.today);
      Promise.all([
        fetchJson(LEGACY_BASE + '/catData.json').catch(function () { return null; }),
        fetchJson(LEGACY_BASE + '/records.json').catch(function () { return null; }),
        fetchJson(LEGACY_BASE + '/inputData/' + encDay + '.json').catch(function () { return null; })
      ]).then(function (res) {
        if (state.destroyed) return;
        var catData = res[0], records = res[1], dayTree = res[2];
        if (!isObject(catData) && !isObject(records) && !isObject(dayTree)) {
          state.production.legacyLoading = false;
          state.production.legacy = null;
          renderProduction();
          return;
        }
        var inputData = {};
        if (isObject(dayTree)) inputData[state.today] = dayTree;
        state.production.legacy = {
          catData: isObject(catData) ? catData : {},
          inputData: inputData,
          records: records || []
        };
        state.production.legacyLoading = false;
        renderProduction();
      }).catch(function (err) {
        if (state.destroyed) return;
        state.production.legacyLoading = false;
        state.production.legacyError = err && err.message ? err.message : '';
        renderProduction();
      });
    }

    function renderOrigin() {
      if (!originHost || state.destroyed) return;
      if (state.catalog.loading) {
        originHost.innerHTML = originSummaryHtml({ multiCount: 0, productCount: 0 });
        return;
      }
      if (state.catalog.error) {
        originHost.innerHTML = originSummaryHtml({ multiCount: 0, productCount: 0 });
        return;
      }
      originHost.innerHTML = originSummaryHtml(summarizeOrigin(state.catalog.index));
    }

    function renderNotice() {
      if (!noticeHost || state.destroyed) return;
      noticeHost.innerHTML = noticeSummaryHtml(state.notices.rows, {
        loading: state.notices.loading,
        error: state.notices.error
      });
    }

    function renderCalendar() {
      if (!calHost || state.destroyed) return;
      calHost.innerHTML = calendarSummaryHtml(state.events.rows, {
        loading: state.events.loading,
        error: state.events.error,
        today: state.today,
        viewMonth: state.cal.viewMonth,
        selected: state.cal.selected
      });
    }

    /* 미니 달력: ‹ › 오늘 · 날짜 선택 (이벤트 위임 1회 등록) */
    function handleCalClick(e) {
      if (state.destroyed || !calHost) return;
      var target = e && e.target;
      var navBtn = target && target.closest ? target.closest('[data-cal-nav]') : null;
      if (navBtn && calHost.contains(navBtn)) {
        state.cal = miniCalNext(state.cal, navBtn.getAttribute('data-cal-nav'), state.today);
        renderCalendar();
        return;
      }
      var dayBtn = target && target.closest ? target.closest('[data-cal-date]') : null;
      if (dayBtn && calHost.contains(dayBtn)) {
        state.cal = miniCalNext(state.cal, 'select:' + dayBtn.getAttribute('data-cal-date'), state.today);
        renderCalendar();
      }
    }
    if (calHost) calHost.addEventListener('click', handleCalClick);

    renderOrder();
    renderProduction();
    renderOrigin();
    renderNotice();
    renderCalendar();

    /* 읽기 전용 구독 (운영 DB 쓰기 없음) */
    var offCatalog = store.onValue(cfg.paths.catalog, function (raw) {
      if (state.destroyed) return;
      state.catalog = {
        loading: false,
        error: '',
        raw: raw,
        index: productsLayer ? productsLayer.buildProductIndex(raw) : null
      };
      renderOrder();
      renderOrigin();
    }, function (err) {
      if (state.destroyed) return;
      state.catalog = {
        loading: false,
        error: friendlyError(err, '제품·지점 목록을 불러오지 못했습니다.'),
        raw: null,
        index: null
      };
      renderOrder();
      renderOrigin();
    });

    var offOrders = store.onValue(cfg.paths.orders + '/' + state.today, function (raw) {
      if (state.destroyed) return;
      state.orders = { loading: false, error: '', raw: raw };
      renderOrder();
    }, function (err) {
      if (state.destroyed) return;
      state.orders = { loading: false, error: friendlyError(err, '오늘의 발주 현황을 불러오지 못했습니다.'), raw: null };
      renderOrder();
    });

    var offProduction = store.onValue(cfg.paths.productionDiaryData, function (raw) {
      if (state.destroyed) return;
      state.production = { loading: false, error: '', raw: raw, legacy: null, legacyLoading: false, legacyError: '' };
      var ph = productionHelpers();
      if (ph && !ph.hasProdData(raw)) ensureLegacyProduction();
      renderProduction();
    }, function (err) {
      if (state.destroyed) return;
      state.production = { loading: false, error: friendlyError(err, '생산일지를 불러오지 못했습니다.'), raw: null, legacy: null, legacyLoading: false, legacyError: '' };
      renderProduction();
    });

    var offBulletin = store.subscribeBulletin(function (rows) {
      if (state.destroyed) return;
      state.notices = { loading: false, error: '', rows: rows };
      renderNotice();
    }, function (err) {
      if (state.destroyed) return;
      state.notices = { loading: false, error: friendlyError(err, '공지사항을 불러오지 못했습니다.'), rows: [] };
      renderNotice();
    });

    var offEvents = store.subscribeCalendarEvents(function (rows) {
      if (state.destroyed) return;
      state.events = { loading: false, error: '', rows: rows };
      renderCalendar();
    }, function (err) {
      if (state.destroyed) return;
      state.events = { loading: false, error: friendlyError(err, '일정을 불러오지 못했습니다.'), rows: [] };
      renderCalendar();
    });

    return function cleanup() {
      state.destroyed = true;
      if (calHost) calHost.removeEventListener('click', handleCalClick);
      if (offCatalog) { try { offCatalog(); } catch (e) { /* ignore */ } }
      if (offOrders) { try { offOrders(); } catch (e) { /* ignore */ } }
      if (offProduction) { try { offProduction(); } catch (e) { /* ignore */ } }
      if (offBulletin) { try { offBulletin(); } catch (e) { /* ignore */ } }
      if (offEvents) { try { offEvents(); } catch (e) { /* ignore */ } }
    };
  }

  WS.views.dashboard = {
    mount: mount,
    helpers: {
      NOTICE_LIMIT: NOTICE_LIMIT,
      CAL_WEEKDAYS: CAL_WEEKDAYS,
      shiftDate: shiftDate,
      formatSavedStamp: formatSavedStamp,
      isDungokSharedProduct: isDungokSharedProduct,
      summarizeOrders: summarizeOrders,
      summarizeProduction: summarizeProduction,
      eventsByDate: eventsByDate,
      eventsOnDate: eventsOnDate,
      miniCalendarCells: miniCalendarCells,
      calDateLabel: calDateLabel,
      miniCalNext: miniCalNext,
      latestNotices: latestNotices,
      stripNoticeHtml: stripNoticeHtml,
      noticeExcerpt: noticeExcerpt,
      summarizeOrigin: summarizeOrigin,
      orderSummaryHtml: orderSummaryHtml,
      productionSummaryHtml: productionSummaryHtml,
      originSummaryHtml: originSummaryHtml,
      noticeSummaryHtml: noticeSummaryHtml,
      calendarSummaryHtml: calendarSummaryHtml
    }
  };
})();
