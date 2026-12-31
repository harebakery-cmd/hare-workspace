/*
 * 원산지(원라벨 관리) — 원산지 버전 선택 · 이름표(원라벨) 확인 · 복사
 * ------------------------------------------------------------
 * 기존 게시판 관리(admin.js) 안에 있던 "원산지 버전 관리" 탭을 독립 화면으로 옮겼습니다.
 *  - 다중 원산지 선택: 원산지가 실제로 다른 중복 레코드(¹·² 변형)를 제품 1개 카드로 묶어
 *    버전 선택 · 이름표 미리보기 · 문구 복사 · 선택 내역 JSON 내보내기
 *  - 전체 제품 원산지: 단일 원산지까지 포함한 대표 제품 전체를 검색해 원산지·이름표 문구 확인 & 복사
 *  - Firebase 연결 시 선택값은 hareharePortal/shared/catalog/originSelection 으로 실시간 동기화되어
 *    쇼카드 및 POP 스튜디오(showcard.js)와 전 기기에서 즉시 공유됩니다. (관리자만 저장 · 비관리자 읽기 전용)
 *    DB가 비어 있으면 기본 원산지만 표시하고 자동 write는 0건입니다.
 *  - 테스트/오프라인(WS.store.db 없음)에서는 기존 localStorage('hare-ws-origin-selection') 미리보기로 동작합니다.
 *  - 재료 · 라벨 라이브러리 탭(WS.ingredients.mountLibrary): 라벨 사진 자동 압축 업로드 · AI 자동 판독 ·
 *    재료/원산지 레코드를 shared/catalog/ingredients 에 실시간 저장하고 배합표 · 원라벨 · 쇼카드가 함께 씁니다.
 *    (#/origin?tab=library 로 바로 열 수 있습니다.)
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util;
  var store = WS.store;
  var cfg = WS.config;
  var productsLayer = WS.products;
  var esc = util.esc;

  var ALL_PAGE_SIZE = 60;

  var ORIGIN_FILTERS = [
    { key: 'all', label: '전체' },
    { key: 'milk', label: '우유 원산지 변경' },
    { key: 'mango', label: '망고·기타' },
    { key: 'recipe', label: '레시피 상이' }
  ];

  var ORIGIN_KIND_LABELS = {
    milk: '우유 원산지',
    mango: '망고·기타',
    recipe: '레시피 상이',
    other: '원산지 변경'
  };

  function originKindLabel(kind) {
    return ORIGIN_KIND_LABELS[kind] || ORIGIN_KIND_LABELS.other;
  }

  function originMatchesFilter(kind, filter) {
    if (!filter || filter === 'all') return true;
    if (filter === 'mango') return kind === 'mango' || kind === 'other' || !kind;
    return kind === filter;
  }

  /* 발주표 · 생산일지 약칭(orderName / productionName) 보조 배지 — 메인 이름은 항상 고객 판매명(name) */
  function abbrBadgeHtml(entry) {
    if (!entry) return '';
    var name = String(entry.canonicalName || entry.name || '');
    var labels = [];
    var o = String(entry.orderName || '').trim();
    var pr = String(entry.productionName || '').trim();
    if (o && o !== name && labels.indexOf(o) < 0) labels.push(o);
    if (pr && pr !== name && labels.indexOf(pr) < 0) labels.push(pr);
    if (!labels.length) return '';
    return '<span class="badge badge-abbr" title="발주표 · 생산일지 약칭">약칭 · ' + esc(labels.join(' / ')) + '</span>';
  }

  /* filterOriginGroups(index, search, filter) — 다중 원산지 제품(originOptions >= 2)만 1제품 1카드로 */
  function filterOriginGroups(index, search, filter) {
    var groups = (index && index.originGroups) || [];
    var q = String(search || '').trim().toLowerCase();
    var list = groups.filter(function (rep) {
      if (!originMatchesFilter(rep.originKind || 'other', filter || 'all')) return false;
      if (!q) return true;
      var active = productsLayer ? productsLayer.getActiveOrigin(rep) : null;
      var hay = [
        rep.canonicalName || rep.name || '',
        rep.orderName || '',
        rep.productionName || '',
        rep.category || '',
        rep.id || '',
        active ? active.originText : '',
        active ? active.label : '',
        (rep.originOptions || []).map(function (o) {
          return [o.label, o.shortLabel, o.diffSummary, o.sourceId, o.sourceName, (o.origins || []).join(' ')].join(' ');
        }).join(' ')
      ].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    list.sort(function (a, b) {
      var d = String(a.category || '').localeCompare(String(b.category || ''), 'ko');
      if (d) return d;
      return String(a.canonicalName || a.name || '').localeCompare(String(b.canonicalName || b.name || ''), 'ko');
    });
    return list;
  }

  function originFilterCounts(index) {
    var counts = { all: 0, milk: 0, mango: 0, recipe: 0 };
    var groups = (index && index.originGroups) || [];
    groups.forEach(function (rep) {
      var kind = rep.originKind || 'other';
      counts.all++;
      if (kind === 'milk') counts.milk++;
      else if (kind === 'mango' || kind === 'other') counts.mango++;
      else if (kind === 'recipe') counts.recipe++;
    });
    return counts;
  }

  /* 안내 배너: 실시간 동기화 모드에서는 깔끔한 실시간 배지 + 전 기기 반영 안내, 오프라인은 기존 v2 미리보기 안내 */
  function originNoticeHtml(opts) {
    var o = opts || {};
    if (!o.realtime) {
      return '<section class="card origin-notice-card">' +
          '<div class="origin-notice-row">' +
            '<span class="badge badge-warn">v2 미리보기</span>' +
            '<p>현재 선택값은 이 기기(<code>localStorage</code>)의 v2 미리보기 설정으로 저장되며, 운영 DB(<code>main</code>)에는 아직 쓰지 않습니다.</p>' +
          '</div>' +
        '</section>';
    }
    var admin = o.canManage === true;
    return '<section class="card origin-notice-card is-realtime" data-origin-realtime>' +
        '<div class="origin-notice-row">' +
          '<span class="badge badge-ok">실시간 동기화</span>' +
          '<p>선택값은 관리자 저장 즉시 전 기기(원산지·쇼카드)에 반영됩니다.' + (admin ? '' : ' 현재 계정은 <strong>읽기 전용</strong>입니다.') + '</p>' +
        '</div>' +
        (admin ? '' : '<p class="hint" data-origin-readonly>원산지 선택 변경은 관리자만 저장할 수 있습니다. (최고관리자 또는 승인된 관리자 계정으로 로그인)</p>') +
        (o.syncError ? '<p class="hint" role="alert" data-origin-sync-error>' + esc(o.syncError) + '</p>' : '') +
      '</section>';
  }

  function originCardHtml(rep, realtime) {
    var active = productsLayer ? productsLayer.getActiveOrigin(rep) : null;
    var options = (rep && rep.originOptions) || [];
    var name = rep.canonicalName || rep.name || '';
    var cid = rep.canonicalId || rep.id || '';
    var pills = options.map(function (o) {
      var isActive = !!(active && active.optionKey === o.key);
      return '<button type="button" class="origin-pill' + (isActive ? ' is-active' : '') + '"' +
        ' role="radio" aria-checked="' + (isActive ? 'true' : 'false') + '"' +
        ' data-action="select-origin" data-canonical-id="' + esc(cid) + '" data-option-key="' + esc(o.key) + '"' +
        ' title="' + esc(o.diffSummary || o.label || '') + '">' +
        esc(o.shortLabel || o.label || '') +
        '</button>';
    }).join('');
    var statusBadge = rep.active ? '' : '<span class="badge badge-muted">중단 제품</span>';
    var sourceRows = options.map(function (o) {
      return '<li>' +
        '<code>' + esc(o.sourceId) + '</code> ' +
        '<span class="origin-source-name">' + esc(o.sourceName) + '</span>' +
        ' <span class="origin-source-tags">' +
        (o.active ? '<span class="badge badge-ok">활성</span>' : '<span class="badge badge-muted">비활성</span>') +
        (o.isDefault ? ' <span class="badge badge-accent">대표</span>' : '') +
        (active && active.optionKey === o.key ? ' <span class="badge badge-warn">선택됨</span>' : '') +
        '</span>' +
        '<div class="origin-source-origins">' + esc((o.origins || []).join(' / ') || '원산지 미입력') + '</div>' +
        '</li>';
    }).join('');
    var activeDiff = active && active.option ? (active.option.diffSummary || active.label || '') : '';
    return '<article class="origin-card" data-canonical-id="' + esc(cid) + '">' +
      '<div class="origin-card-head">' +
        '<div class="origin-heading">' +
          '<h3 class="origin-name">' + esc(name) + '</h3>' +
          '<p class="origin-meta">' +
            '<span class="badge badge-muted">' + esc(rep.category || '미분류') + '</span>' +
            abbrBadgeHtml(rep) +
            '<span class="origin-price">' + esc(productsLayer ? productsLayer.formatPrice(rep.price) : '') + '</span>' +
            '<span class="origin-option-count">원산지 버전 ' + options.length + '개</span>' +
            statusBadge +
          '</p>' +
        '</div>' +
        '<span class="badge badge-accent origin-kind">' + esc(originKindLabel(rep.originKind || 'other')) + '</span>' +
      '</div>' +
      '<div class="origin-pills" role="radiogroup" aria-label="' + esc(name) + ' 원산지 버전 선택">' + pills + '</div>' +
      '<p class="origin-active-line">' +
        '<span class="origin-active-cap">현재 선택</span>' +
        '<strong class="origin-active-label">' + esc(active ? active.label : '') + '</strong>' +
        '<span class="origin-active-diff">' + esc(activeDiff) + '</span>' +
        (active && active.selected ? '<span class="badge badge-warn">' + (realtime ? '관리자 선택' : '이 기기 선택') + '</span>' : '<span class="badge badge-muted">기본값</span>') +
      '</p>' +
      '<div class="origin-preview">' +
        '<div class="origin-preview-head">' +
          '<span class="origin-preview-cap">이름표(원라벨) 출력 미리보기</span>' +
          '<button type="button" class="btn btn-sm" data-action="copy-label" data-canonical-id="' + esc(cid) + '">문구 복사</button>' +
        '</div>' +
        '<pre class="origin-label-text">' + esc(active ? active.labelText : '') + '</pre>' +
        '<p class="origin-origins-line">원산지 · ' + esc(active ? active.originText : '원산지 미입력') + '</p>' +
      '</div>' +
      '<details class="origin-sources">' +
        '<summary>원본 레코드 ' + options.length + '건 (¹·² 변형 포함 · 통합 대상)</summary>' +
        '<ul class="origin-source-list">' + sourceRows + '</ul>' +
      '</details>' +
    '</article>';
  }

  function originListHtml(opts) {
    var o = opts || {};
    var list = filterOriginGroups(o.index, o.search, o.filter);
    if (!list.length) {
      return '<div class="card empty">조건에 맞는 다중 원산지 제품이 없습니다.</div>';
    }
    return list.map(function (rep) { return originCardHtml(rep, o.realtime); }).join('');
  }

  function originResultsHtml(opts) {
    var o = opts || {};
    var index = o.index;
    var total = (index && index.originGroups && index.originGroups.length) || 0;
    var list = filterOriginGroups(index, o.search, o.filter);
    return '<div class="origin-list-head">' +
        '<strong>원산지 버전 제품</strong>' +
        '<span class="count" id="origin-count">' + list.length + ' / ' + total + '개</span>' +
      '</div>' +
      '<div id="origin-list" class="origin-list">' + originListHtml(o) + '</div>';
  }

  function originTabHtml(opts) {
    var o = opts || {};
    var notice = originNoticeHtml(o);
    if (o.loading) {
      return notice + '<div class="card empty">원산지 버전 목록을 불러오는 중입니다…</div>';
    }
    if (o.error) {
      return notice + '<div class="card empty is-error" role="alert">' + esc(o.error) + '</div>';
    }
    var index = o.index;
    var groups = (index && index.originGroups) || [];
    if (!groups.length) {
      return notice + '<div class="card empty">여러 원산지 버전이 있는 제품이 없습니다.</div>';
    }
    var counts = originFilterCounts(index);
    var currentFilter = o.filter || 'all';
    var chips = ORIGIN_FILTERS.map(function (f) {
      return '<button type="button" class="chip-btn' + (currentFilter === f.key ? ' is-active' : '') + '"' +
        ' data-origin-filter="' + f.key + '" aria-pressed="' + (currentFilter === f.key ? 'true' : 'false') + '">' +
        esc(f.label) + ' <span class="chip-count">' + (counts[f.key] || 0) + '</span>' +
        '</button>';
    }).join('');
    var toolbar =
      '<section class="card origin-toolbar-card">' +
        '<div class="origin-toolbar">' +
          '<label class="field origin-search-field">제품 · 원산지 검색' +
            '<input type="search" data-origin-search value="' + esc(o.search || '') + '" placeholder="예: 우유마들렌, 폴란드산, 망고" autocomplete="off">' +
          '</label>' +
          '<div class="origin-filter-chips" role="group" aria-label="원산지 변경 유형 필터">' + chips + '</div>' +
        '</div>' +
        '<p class="hint">원산지가 실제로 다른 중복 레코드만 제품 1개 카드로 묶었습니다. ¹·² 변형은 따로 보이지 않습니다.</p>' +
      '</section>';
    var results = '<section class="origin-results" id="origin-results">' + originResultsHtml(o) + '</section>';
    var footer =
      '<section class="card origin-footer-card">' +
        '<div class="origin-footer-row">' +
          '<button type="button" class="btn btn-dark btn-sm" data-action="export-origins">선택 내역 JSON 내보내기</button>' +
          '<span class="hint">실제 운영 DB 일괄 반영 전 검토 · 백업용입니다. 운영 DB에는 쓰지 않습니다.</span>' +
        '</div>' +
      '</section>';
    return notice + toolbar + results + footer;
  }

  /* ---------------- 전체 제품 원산지 탭 ---------------- */

  function filterFullProducts(index, search) {
    var list = (index && index.canonicalProducts) || [];
    var q = String(search || '').trim().toLowerCase();
    var out = list.filter(function (entry) {
      if (!entry) return false;
      if (!q) return true;
      var active = productsLayer ? productsLayer.getActiveOrigin(entry) : null;
      var hay = [
        entry.canonicalName || entry.name || '',
        entry.orderName || '',
        entry.productionName || '',
        entry.category || '',
        entry.id || '',
        (entry.origins || []).join(' '),
        entry.allergens || '',
        active ? active.originText : '',
        active ? active.label : ''
      ].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    out.sort(function (a, b) {
      var d = String(a.category || '').localeCompare(String(b.category || ''), 'ko');
      if (d) return d;
      return String(a.canonicalName || a.name || '').localeCompare(String(b.canonicalName || b.name || ''), 'ko');
    });
    return out;
  }

  function fullProductCardHtml(entry, realtime) {
    var active = productsLayer ? productsLayer.getActiveOrigin(entry) : null;
    var options = (entry && entry.originOptions) || [];
    var hasOptions = options.length >= 2;
    var name = entry.canonicalName || entry.name || '';
    var cid = entry.canonicalId || entry.id || '';
    var pills = hasOptions
      ? '<div class="origin-pills" role="radiogroup" aria-label="' + esc(name) + ' 원산지 버전 선택">' +
          options.map(function (o) {
            var isActive = !!(active && active.optionKey === o.key);
            return '<button type="button" class="origin-pill' + (isActive ? ' is-active' : '') + '"' +
              ' role="radio" aria-checked="' + (isActive ? 'true' : 'false') + '"' +
              ' data-action="select-origin" data-canonical-id="' + esc(cid) + '" data-option-key="' + esc(o.key) + '"' +
              ' title="' + esc(o.diffSummary || o.label || '') + '">' +
              esc(o.shortLabel || o.label || '') +
              '</button>';
          }).join('') +
        '</div>'
      : '';
    var labelText = active
      ? active.labelText
      : (productsLayer && productsLayer.buildOriginLabelText ? productsLayer.buildOriginLabelText(name, entry.origins || []) : '');
    return '<article class="origin-card origin-card-compact" data-canonical-id="' + esc(cid) + '">' +
      '<div class="origin-card-head">' +
        '<div class="origin-heading">' +
          '<h3 class="origin-name">' + esc(name) + '</h3>' +
          '<p class="origin-meta">' +
            '<span class="badge badge-muted">' + esc(entry.category || '미분류') + '</span>' +
            abbrBadgeHtml(entry) +
            '<span class="origin-price">' + esc(productsLayer ? productsLayer.formatPrice(entry.price) : '') + '</span>' +
            (hasOptions ? '<span class="badge badge-accent">원산지 버전 ' + options.length + '개</span>' : '') +
            (entry.active === false ? '<span class="badge badge-muted">중단 제품</span>' : '') +
          '</p>' +
        '</div>' +
        '<button type="button" class="btn btn-sm" data-action="copy-label" data-canonical-id="' + esc(cid) + '">문구 복사</button>' +
      '</div>' +
      pills +
      (hasOptions && active && active.label
        ? '<p class="origin-active-line">' +
            '<span class="origin-active-cap">현재 선택</span>' +
            '<strong class="origin-active-label">' + esc(active.label) + '</strong>' +
            (active.selected ? '<span class="badge badge-warn">' + (realtime ? '관리자 선택' : '이 기기 선택') + '</span>' : '<span class="badge badge-muted">기본값</span>') +
          '</p>'
        : '') +
      '<pre class="origin-label-text">' + esc(labelText) + '</pre>' +
      '<p class="origin-origins-line">원산지 · ' + esc(active ? active.originText : '원산지 미입력') + '</p>' +
    '</article>';
  }

  function fullResultsHtml(opts) {
    var o = opts || {};
    var index = o.index;
    var total = (index && index.canonicalProducts && index.canonicalProducts.length) || 0;
    var list = filterFullProducts(index, o.search);
    var pageSize = Number(o.limit) > 0 ? Number(o.limit) : ALL_PAGE_SIZE;
    var shown = list.slice(0, pageSize);
    var cards = shown.length
      ? shown.map(function (entry) { return fullProductCardHtml(entry, o.realtime); }).join('')
      : '<div class="card empty">조건에 맞는 제품이 없습니다.</div>';
    return '<div class="origin-list-head">' +
        '<strong>전체 대표 제품</strong>' +
        '<span class="count" id="origin-all-count">' + list.length + ' / ' + total + '개</span>' +
      '</div>' +
      '<div id="origin-all-list" class="origin-list">' + cards + '</div>' +
      (list.length > pageSize
        ? '<div class="origin-more-row"><button type="button" class="btn btn-sm" data-action="origin-all-more">더 보기 (+' + Math.min(ALL_PAGE_SIZE, list.length - pageSize) + ')</button></div>'
        : '');
  }

  function fullTabHtml(opts) {
    var o = opts || {};
    var notice = originNoticeHtml(o);
    if (o.loading) {
      return notice + '<div class="card empty">전체 제품 목록을 불러오는 중입니다…</div>';
    }
    if (o.error) {
      return notice + '<div class="card empty is-error" role="alert">' + esc(o.error) + '</div>';
    }
    var index = o.index;
    var total = (index && index.canonicalProducts && index.canonicalProducts.length) || 0;
    if (!total) {
      return notice + '<div class="card empty">등록된 제품이 없습니다.</div>';
    }
    var toolbar =
      '<section class="card origin-toolbar-card">' +
        '<div class="origin-all-toolbar">' +
          '<label class="field origin-search-field">전체 제품 · 원산지 검색' +
            '<input type="search" data-origin-all-search value="' + esc(o.search || '') + '" placeholder="예: 우유마들렌, 딸기잼, 케익" autocomplete="off">' +
          '</label>' +
        '</div>' +
        '<p class="hint">단일 원산지 제품까지 포함한 ' + total + '개 대표 제품입니다. 이름표(원라벨) 문구를 확인하고 복사할 수 있습니다.</p>' +
      '</section>';
    var results = '<section class="origin-results" id="origin-all-results">' + fullResultsHtml(o) + '</section>';
    return notice + toolbar + results;
  }

  /* ---------------- 클립보드 · 다운로드 ---------------- */

  function copyToClipboard(text) {
    if (typeof navigator !== 'undefined' && navigator && navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand && document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error('복사 실패'));
      } catch (e) {
        reject(e);
      }
    });
  }

  function downloadJson(filename, data) {
    var json = JSON.stringify(data, null, 2);
    var blob = new Blob([json], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 1000);
  }

  function notifyOriginChange() {
    try {
      if (typeof window.dispatchEvent === 'function' && typeof window.CustomEvent === 'function') {
        window.dispatchEvent(new window.CustomEvent('hare-ws-origin-change'));
      }
    } catch (e) { /* ignore */ }
  }

  /* ---------------- 뷰 ---------------- */

  function mount(container, item, params) {
    var initialTab = (params && (params.tab === 'library' || params.tab === 'all')) ? params.tab : 'multi';
    var state = {
      tab: initialTab,
      libHandle: null,
      index: null,
      loading: true,
      error: '',
      originSearch: '',
      originFilter: 'all',
      allSearch: '',
      allLimit: ALL_PAGE_SIZE
    };

    container.innerHTML =
      '<div class="page-head">' +
        '<div>' +
          '<span class="eyebrow">ORIGIN · LABEL</span>' +
          '<h2>원산지(원라벨 관리)</h2>' +
          '<p>제품별 원산지 버전을 선택하고 이름표(원라벨) 출력 문구를 확인·복사합니다.</p>' +
        '</div>' +
        '<div class="page-actions origin-head-actions">' +
          '<a class="link-quiet" href="#/showcard">쇼카드 · POP 미리보기 →</a>' +
          '<a class="link-quiet" href="https://harebakery-cmd.github.io/showcard/" target="_blank" rel="noopener noreferrer">쇼카드 앱 열기 ↗</a>' +
          '<a class="link-quiet" href="https://harebakery-cmd.github.io/hare-allergen/" target="_blank" rel="noopener noreferrer">알레르기 앱 열기 ↗</a>' +
        '</div>' +
      '</div>' +
      '<div class="tabs" role="tablist" aria-label="원산지 관리 탭">' +
        '<button type="button" class="auth-tab is-active" role="tab" data-origin-tab="multi" id="origin-tab-multi" aria-selected="true" aria-controls="origin-panel">다중 원산지 선택 <span class="origin-tab-count" id="origin-tab-count-multi">(…)</span></button>' +
        '<button type="button" class="auth-tab" role="tab" data-origin-tab="all" id="origin-tab-all" aria-selected="false" aria-controls="origin-panel">전체 제품 원산지 <span class="origin-tab-count" id="origin-tab-count-all">(…)</span></button>' +
        '<button type="button" class="auth-tab' + (initialTab === 'library' ? ' is-active' : '') + '" role="tab" data-origin-tab="library" id="origin-tab-library" aria-selected="' + (initialTab === 'library' ? 'true' : 'false') + '" aria-controls="origin-panel">재료 · 라벨 라이브러리 <span class="origin-tab-count" id="origin-tab-count-library">(…)</span></button>' +
      '</div>' +
      '<div id="origin-panel" role="tabpanel" aria-live="polite"></div>';

    var panel = container.querySelector('#origin-panel');
    var countMulti = container.querySelector('#origin-tab-count-multi');
    var countAll = container.querySelector('#origin-tab-count-all');
    var countLibrary = container.querySelector('#origin-tab-count-library');

    function renderTabs() {
      var tabs = container.querySelectorAll('[data-origin-tab]');
      for (var i = 0; i < tabs.length; i++) {
        var t = tabs[i];
        var selected = t.getAttribute('data-origin-tab') === state.tab;
        t.setAttribute('aria-selected', selected ? 'true' : 'false');
        t.className = 'auth-tab' + (selected ? ' is-active' : '');
      }
      if (state.index) {
        if (countMulti) countMulti.textContent = '(' + ((state.index.originGroups || []).length) + ')';
        if (countAll) countAll.textContent = '(' + ((state.index.canonicalProducts || []).length) + ')';
      }
      if (countLibrary) {
        countLibrary.textContent = '(' + (WS.ingredients && WS.ingredients.getList ? WS.ingredients.getList().length : 0) + ')';
      }
    }

    /* 재료 · 라벨 라이브러리 탭 — WS.ingredients.mountLibrary 가 자체 DOM/구독을 관리 */
    function renderLibraryTab(rt) {
      if (state.libHandle) {
        state.libHandle.update({ canManage: rt.canManage, realtime: rt.realtime, syncError: rt.syncError });
        return;
      }
      if (!WS.ingredients || !WS.ingredients.mountLibrary) {
        panel.innerHTML = '<div class="card empty">재료·라벨 라이브러리를 불러오지 못했습니다.</div>';
        return;
      }
      state.libHandle = WS.ingredients.mountLibrary(panel, { canManage: rt.canManage, realtime: rt.realtime, syncError: rt.syncError });
    }

    function dropLibraryTab() {
      if (!state.libHandle) return;
      try { state.libHandle.cleanup(); } catch (e) { /* ignore */ }
      state.libHandle = null;
    }

    function realtimeOpts() {
      var sync = (productsLayer && productsLayer.getOriginSyncState) ? productsLayer.getOriginSyncState() : {};
      return {
        realtime: !!(productsLayer && productsLayer.isOriginRealtime && productsLayer.isOriginRealtime()),
        canManage: !!(productsLayer && productsLayer.canManageOriginSelection && productsLayer.canManageOriginSelection()),
        syncError: sync.error || ''
      };
    }

    function render() {
      if (!panel) return;
      renderTabs();
      var rt = realtimeOpts();
      if (state.tab === 'library') {
        renderLibraryTab(rt);
        return;
      }
      dropLibraryTab();
      if (state.tab === 'all') {
        panel.innerHTML = fullTabHtml({
          index: state.index,
          loading: state.loading,
          error: state.error,
          search: state.allSearch,
          limit: state.allLimit,
          realtime: rt.realtime,
          canManage: rt.canManage,
          syncError: rt.syncError
        });
      } else {
        panel.innerHTML = originTabHtml({
          index: state.index,
          loading: state.loading,
          error: state.error,
          search: state.originSearch,
          filter: state.originFilter,
          realtime: rt.realtime,
          canManage: rt.canManage,
          syncError: rt.syncError
        });
      }
    }

    function refreshOriginResults() {
      var host = panel.querySelector('#origin-results');
      if (!host) return;
      host.innerHTML = originResultsHtml({
        index: state.index,
        search: state.originSearch,
        filter: state.originFilter,
        realtime: realtimeOpts().realtime
      });
    }

    function refreshAllResults() {
      var host = panel.querySelector('#origin-all-results');
      if (!host) return;
      host.innerHTML = fullResultsHtml({
        index: state.index,
        search: state.allSearch,
        limit: state.allLimit,
        realtime: realtimeOpts().realtime
      });
    }

    function findEntry(cid) {
      if (!state.index || !cid) return null;
      var direct = state.index.byId && state.index.byId[cid];
      if (direct && direct.canonicalId && state.index.byId[direct.canonicalId]) return state.index.byId[direct.canonicalId];
      return direct || null;
    }

    function handleAction(btn) {
      var action = btn.getAttribute('data-action');
      var cid = btn.getAttribute('data-canonical-id');
      if (action === 'select-origin') {
        var optionKey = btn.getAttribute('data-option-key');
        if (!cid || !optionKey || !productsLayer) return;
        if (productsLayer.isOriginRealtime && productsLayer.isOriginRealtime()) {
          /* 실시간 모드: 관리자만 저장 가능, 비관리자는 읽기 전용 */
          if (!productsLayer.canManageOriginSelection()) {
            util.toast('원산지 선택은 관리자만 변경할 수 있습니다. (읽기 전용)', 'error');
            return;
          }
          productsLayer.saveOriginSelection(cid, optionKey).then(function () {
            var entryR = findEntry(cid);
            var activeR = entryR ? productsLayer.getActiveOrigin(entryR) : null;
            if (activeR) util.toast((activeR.displayName || '') + ' → ' + activeR.label + ' 선택 (실시간 동기화 — 전 기기 반영)');
            render();
          }).catch(function (err) {
            var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
            util.toast('원산지 선택을 저장하지 못했습니다. ' + msg, 'error');
            render();
          });
          return;
        }
        productsLayer.setOriginSelection(cid, optionKey);
        notifyOriginChange();
        var entry = findEntry(cid);
        var active = entry ? productsLayer.getActiveOrigin(entry) : null;
        if (active) {
          util.toast((active.displayName || '') + ' → ' + active.label + ' 선택 (이 기기 미리보기)');
        }
        render();
        return;
      }
      if (action === 'copy-label') {
        if (!cid || !productsLayer) return;
        var labelEntry = findEntry(cid);
        var labelActive = labelEntry ? productsLayer.getActiveOrigin(labelEntry) : null;
        if (!labelActive) return;
        copyToClipboard(labelActive.labelText).then(function () {
          util.toast('이름표 문구를 복사했습니다.');
        }).catch(function () {
          util.toast('이름표 문구를 복사하지 못했습니다.', 'error');
        });
        return;
      }
      if (action === 'export-origins') {
        if (!productsLayer) return;
        try {
          var data = productsLayer.buildOriginExport(state.index);
          var filename = 'hare-origin-selection-' + util.todayKST().replace(/-/g, '') + '.json';
          downloadJson(filename, data);
          util.toast('선택 내역 JSON을 내보냈습니다. (' + data.selections.length + '개 제품)');
        } catch (err) {
          util.toast('선택 내역을 내보내지 못했습니다: ' + (err && err.message ? err.message : '오류'), 'error');
        }
        return;
      }
      if (action === 'origin-all-more') {
        state.allLimit += ALL_PAGE_SIZE;
        render();
      }
    }

    function handleClick(e) {
      var tabBtn = e.target.closest ? e.target.closest('[data-origin-tab]') : null;
      if (tabBtn && container.contains(tabBtn)) {
        var nextTab = tabBtn.getAttribute('data-origin-tab') || 'multi';
        if (nextTab === state.tab) return;
        state.tab = nextTab;
        render();
        return;
      }

      var filterBtn = e.target.closest ? e.target.closest('[data-origin-filter]') : null;
      if (filterBtn && container.contains(filterBtn)) {
        state.originFilter = filterBtn.getAttribute('data-origin-filter') || 'all';
        render();
        return;
      }

      var actionBtn = e.target.closest ? e.target.closest('[data-action="select-origin"], [data-action="copy-label"], [data-action="export-origins"], [data-action="origin-all-more"]') : null;
      if (actionBtn && container.contains(actionBtn)) {
        handleAction(actionBtn);
        return;
      }
    }

    function handleInput(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-origin-search]')) {
        state.originSearch = t.value || '';
        refreshOriginResults();
      } else if (t.matches('[data-origin-all-search]')) {
        state.allSearch = t.value || '';
        state.allLimit = ALL_PAGE_SIZE;
        refreshAllResults();
      }
    }

    function onStorage(e) {
      if (!e || !e.key || e.key === (productsLayer && productsLayer.ORIGIN_SELECTION_KEY)) render();
    }

    function onOriginChange() { render(); }

    var offCatalog = store.onValue(cfg.paths.catalog, function (raw) {
      state.index = productsLayer ? productsLayer.buildProductIndex(raw) : null;
      state.loading = false;
      state.error = '';
      render();
    }, function (err) {
      state.loading = false;
      state.error = '제품·원산지 목록을 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
      render();
    });

    /* 원산지 선택값 실시간 스냅샷(originSelection) 도착 시 다시 그리기 */
    var offOriginSync = (productsLayer && productsLayer.subscribeOriginSelection)
      ? productsLayer.subscribeOriginSelection(function () { if (!state.loading) render(); })
      : null;
    /* 로그인/권한 변경 시 읽기 전용 안내 갱신 */
    var offAuth = (WS.auth && WS.auth.subscribe) ? WS.auth.subscribe(function () { render(); }) : null;
    /* 재료·라벨 라이브러리 탭 개수 실시간 갱신 */
    var offIngredients = (WS.ingredients && WS.ingredients.subscribe)
      ? WS.ingredients.subscribe(function () { if (countLibrary) countLibrary.textContent = '(' + WS.ingredients.getList().length + ')'; })
      : null;

    container.addEventListener('click', handleClick);
    container.addEventListener('input', handleInput);
    window.addEventListener('storage', onStorage);
    window.addEventListener('hare-ws-origin-change', onOriginChange);
    render();

    return function cleanup() {
      if (offCatalog) { try { offCatalog(); } catch (e) { /* ignore */ } }
      if (offOriginSync) { try { offOriginSync(); } catch (e) { /* ignore */ } }
      if (offAuth) { try { offAuth(); } catch (e) { /* ignore */ } }
      if (offIngredients) { try { offIngredients(); } catch (e) { /* ignore */ } }
      dropLibraryTab();
      container.removeEventListener('click', handleClick);
      container.removeEventListener('input', handleInput);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('hare-ws-origin-change', onOriginChange);
    };
  }

  WS.views.origin = {
    mount: mount,
    helpers: {
      ALL_PAGE_SIZE: ALL_PAGE_SIZE,
      ORIGIN_FILTERS: ORIGIN_FILTERS,
      originKindLabel: originKindLabel,
      originMatchesFilter: originMatchesFilter,
      filterOriginGroups: filterOriginGroups,
      originFilterCounts: originFilterCounts,
      originNoticeHtml: originNoticeHtml,
      originCardHtml: originCardHtml,
      originListHtml: originListHtml,
      originResultsHtml: originResultsHtml,
      originTabHtml: originTabHtml,
      filterFullProducts: filterFullProducts,
      fullProductCardHtml: fullProductCardHtml,
      fullResultsHtml: fullResultsHtml,
      fullTabHtml: fullTabHtml,
      buildFullTabHtml: fullTabHtml
    }
  };
})();
