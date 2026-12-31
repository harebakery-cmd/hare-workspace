/*
 * 쇼카드 및 POP 스튜디오
 * ------------------------------------------------------------
 * - 기존 쇼카드 앱(showcard) 열기 버튼과 함께,
 * - 단일 제품 마스터(products.js)와 직접 연동된 원산지 · 이름표(원라벨) · 쇼카드/POP 미리보기 카드를 제공합니다.
 *   · 제품 검색/선택 → 다중 원산지 제품이면 이 화면에서도 원산지 버전([국산] [폴란드산] [독일산])을 바로 전환
 *     (origin.js 와 같은 선택값을 공유 — Firebase 연결 시 shared/catalog/originSelection 실시간 동기화,
 *      오프라인/테스트에서는 localStorage 'hare-ws-origin-selection' 미리보기)
 *   · 원산지 선택 저장은 관리자(isRoot 또는 active admin)만 가능하고 비관리자는 읽기 전용입니다.
 *   · 선택 제품의 이름표(원라벨) 문구 · 쇼카드용 텍스트(제품명 · 가격 · 알레르기 · 원산지) 미리보기 + 복사
 *
 * 쇼카드 문구·이름표는 읽기 전용이며, 운영 DB에는 원산지 선택값(originSelection)만 관리자 선택 시 저장합니다.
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

  var SELECTED_KEY = 'hare-ws-showcard-product';
  var SHOWCARD_URL = 'https://harebakery-cmd.github.io/showcard/';
  var QUICK_LIMIT = 8;

  function readSelectedId() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return '';
      return localStorage.getItem(SELECTED_KEY) || '';
    } catch (e) { return ''; }
  }

  function writeSelectedId(id) {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return;
      if (id) localStorage.setItem(SELECTED_KEY, String(id));
      else localStorage.removeItem(SELECTED_KEY);
    } catch (e) { /* ignore */ }
  }

  function findCanonicalEntry(index, cid) {
    if (!index || !cid) return null;
    var entry = index.byId && index.byId[cid];
    if (!entry) return null;
    var canonId = entry.canonicalId || entry.id;
    return (index.byId && index.byId[canonId]) || entry;
  }

  /* 선택 제품의 미리보기 모델 (원산지 버전 · 이름표 · 쇼카드 문구 + 재료·라벨 라이브러리 연결) */
  function buildPreviewModel(entry, manualIngId) {
    if (!entry) return null;
    var active = productsLayer ? productsLayer.getActiveOrigin(entry) : null;
    var options = (active && active.options) || entry.originOptions || [];
    var hasOptions = options.length > 1;
    var origins = active ? active.origins : (entry.origins || []);
    var originText = active ? active.originText : (origins.length ? origins.join(' / ') : '원산지 미입력');
    var title = entry.canonicalName || entry.name || '';
    /* 발주표 · 생산일지 약칭 보조 배지 (메인 표시는 항상 고객 판매명 name) */
    var abbrLabels = [];
    var abbrOrder = String(entry.orderName || '').trim();
    var abbrProd = String(entry.productionName || '').trim();
    if (abbrOrder && abbrOrder !== title && abbrLabels.indexOf(abbrOrder) < 0) abbrLabels.push(abbrOrder);
    if (abbrProd && abbrProd !== title && abbrLabels.indexOf(abbrProd) < 0) abbrLabels.push(abbrProd);
    var abbrText = abbrLabels.join(' / ');
    var labelText = active ? active.labelText : (productsLayer && productsLayer.buildOriginLabelText
      ? productsLayer.buildOriginLabelText(title, origins)
      : (title + '\n원산지: ' + originText));
    var ingApi = WS.ingredients || null;
    var linkedIngredients = [];
    var allIngredients = [];
    var manualIngredient = null;
    if (ingApi) {
      try { linkedIngredients = ingApi.matchForProduct ? ingApi.matchForProduct(entry) : []; } catch (e1) { linkedIngredients = []; }
      try { allIngredients = ingApi.getList ? ingApi.getList() : []; } catch (e2) { allIngredients = []; }
      if (manualIngId && ingApi.getById) {
        try { manualIngredient = ingApi.getById(manualIngId); } catch (e3) { manualIngredient = null; }
      }
    }
    return {
      canonicalId: entry.canonicalId || entry.id || '',
      id: entry.id || '',
      title: title,
      displayName: title,
      abbrText: abbrText,
      categoryText: entry.category || '미분류',
      priceText: productsLayer ? productsLayer.formatPrice(entry.price) : '',
      allergensText: (entry.allergens && String(entry.allergens).trim()) ? String(entry.allergens) : '알레르기 정보 없음',
      originText: originText,
      originLabel: hasOptions && active ? active.label : '',
      originShortLabel: hasOptions && active ? active.shortLabel : '',
      originOptionKey: active ? active.optionKey : '',
      originIsExplicit: !!(active && active.selected),
      originRealtime: !!(productsLayer && productsLayer.isOriginRealtime && productsLayer.isOriginRealtime()),
      originOptions: options,
      hasOptions: hasOptions,
      labelText: labelText,
      linkedIngredients: linkedIngredients,
      allIngredients: allIngredients,
      manualIngredient: manualIngredient,
      storesText: (entry.stores && entry.stores.length) ? entry.stores.join(' · ') : '지정된 지점 없음',
      active: entry.active !== false
    };
  }

  /* ---------- 연결된 재료·라벨 (WS.ingredients) ---------- */

  function showcardIngItemHtml(ing) {
    var api = WS.ingredients || {};
    var title = api.displayTitle ? api.displayTitle(ing) : (ing.ingredientName || ing.productName || '');
    var sub = [];
    if (ing.productName) sub.push('제품명 · ' + ing.productName);
    if (ing.weight) sub.push('중량 · ' + ing.weight);
    if (ing.ingredients) sub.push('원재료 · ' + ing.ingredients);
    if (ing.allergens && ing.allergens.length) sub.push('알레르기 · ' + ing.allergens.join(', '));
    if (ing.importer) sub.push('수입원 · ' + ing.importer);
    var thumb = api.thumbHtml ? api.thumbHtml(ing, { viewable: true, action: 'showcard-ing-view' }) : '';
    return '<div class="showcard-ing-item" data-ing-id="' + esc(ing.id) + '">' +
        thumb +
        '<div class="showcard-ing-info">' +
          '<strong class="showcard-ing-title">' + esc(title) + '</strong>' +
          (sub.length ? '<span class="hint showcard-ing-sub">' + esc(sub.join(' · ')) + '</span>' : '') +
        '</div>' +
        '<div class="showcard-ing-actions">' +
          '<button type="button" class="btn btn-sm" data-action="copy-ing-origin" data-ing-id="' + esc(ing.id) + '">원산지 문구 복사</button>' +
          (ing.labelImageDataUrl ? '<button type="button" class="btn btn-sm btn-ghost" data-action="showcard-ing-view" data-ing-id="' + esc(ing.id) + '">라벨 사진 보기</button>' : '') +
        '</div>' +
      '</div>';
  }

  function showcardIngSectionHtml(pv) {
    var api = WS.ingredients;
    if (!api) return '';
    var linked = (pv && pv.linkedIngredients) || [];
    var all = (pv && pv.allIngredients) || [];
    var manual = (pv && pv.manualIngredient) || null;
    var linkedHtml = linked.length
      ? '<div class="showcard-ing-list">' + linked.map(showcardIngItemHtml).join('') + '</div>'
      : '<p class="hint showcard-ing-empty">이 제품의 원산지 · 배합표 재료명과 일치하는 등록 재료가 없습니다.' +
          (all.length ? ' 아래에서 재료를 직접 선택해 원산지 문구와 증빙 라벨 사진을 확인할 수 있습니다.' : ' <a href="#/origin?tab=library">원라벨 화면에서 재료·라벨 등록하기 →</a>') + '</p>';
    var selectHtml = all.length
      ? '<label class="field showcard-ing-select-field">재료 직접 선택' +
          '<select data-showcard-ing-select>' +
            '<option value="">라이브러리에서 재료 선택…</option>' +
            all.map(function (ing) {
              var t = api.displayTitle ? api.displayTitle(ing) : ing.ingredientName;
              return '<option value="' + esc(ing.id) + '"' + (manual && manual.id === ing.id ? ' selected' : '') + '>' + esc(t) + (ing.productName ? ' · ' + esc(ing.productName) : '') + '</option>';
            }).join('') +
          '</select>' +
        '</label>'
      : '<p class="hint showcard-ing-empty">등록된 재료·라벨이 없습니다. <a href="#/origin?tab=library">원라벨 화면에서 재료·라벨 등록하기 →</a></p>';
    var manualHtml = manual && manual.id
      ? '<div class="showcard-ing-manual" data-showcard-ing-manual>' +
          '<span class="origin-preview-cap">직접 선택한 재료 · 원산지 문구와 증빙 라벨</span>' +
          showcardIngItemHtml(manual) +
          '<p class="showcard-ing-phrase">원산지 문구: <strong data-showcard-ing-phrase>' + esc(api.displayTitle ? api.displayTitle(manual) : manual.ingredientName) + '</strong></p>' +
        '</div>'
      : '';
    return '<section class="showcard-ing-section" data-showcard-ing-section>' +
        '<div class="origin-preview-head">' +
          '<span class="origin-preview-cap">연결된 재료·라벨</span>' +
          '<span class="hint">제품 원산지 · 배합표 재료명과 자동 연결 (사진 클릭 시 확대)</span>' +
        '</div>' +
        linkedHtml +
        '<div class="showcard-ing-picker-row">' + selectHtml + '</div>' +
        manualHtml +
      '</section>';
  }

  /* 쇼카드용 텍스트: 제품명 · 가격 · 알레르기 · 원산지 */
  function buildShowcardText(pv) {
    var p = pv || {};
    var lines = [];
    lines.push(String(p.title || '').trim());
    lines.push('가격: ' + (p.priceText || '가격 미입력'));
    lines.push('알레르기: ' + (p.allergensText || '알레르기 정보 없음'));
    lines.push('원산지: ' + (p.originText || '원산지 미입력'));
    return lines.join('\n');
  }

  function searchResultsHtml(opts) {
    var o = opts || {};
    var index = o.index;
    var q = String(o.search || '').trim();
    if (!index) return '';
    if (!q) {
      var groups = (index.originGroups || []).slice(0, QUICK_LIMIT);
      if (!groups.length) return '<div class="empty dash-empty">제품을 검색해 선택하세요.</div>';
      return '<p class="showcard-quick-title">다중 원산지 제품 바로가기</p>' +
        '<div class="showcard-quick-chips">' +
          groups.map(function (g) {
            var cid = g.canonicalId || g.id;
            return '<button type="button" class="chip-btn' + (o.selectedId === cid ? ' is-active' : '') + '" data-action="pick" data-canonical-id="' + esc(cid) + '">' + esc(g.canonicalName || g.name) + '</button>';
          }).join('') +
        '</div>';
    }
    var raw = productsLayer ? productsLayer.searchProducts(index, q, { limit: 24 }) : [];
    var seen = {};
    var results = [];
    raw.forEach(function (r) {
      var entry = r && r.entry;
      if (!entry) return;
      var cid = entry.canonicalId || entry.id;
      if (!cid || seen[cid]) return;
      seen[cid] = true;
      results.push(entry);
    });
    if (!results.length) return '<div class="empty dash-empty">검색 결과가 없습니다.</div>';
    return results.slice(0, 12).map(function (entry) {
      var cid = entry.canonicalId || entry.id;
      var canon = findCanonicalEntry(index, cid) || entry;
      var active = productsLayer ? productsLayer.getActiveOrigin(canon) : null;
      var options = (canon.originOptions || []);
      return '<button type="button" class="showcard-result' + (o.selectedId === cid ? ' is-active' : '') + '" data-action="pick" data-canonical-id="' + esc(cid) + '">' +
        '<span class="showcard-result-name">' + esc(canon.canonicalName || canon.name) + '</span>' +
        '<span class="showcard-result-meta">' + esc(canon.category || '미분류') + ' · ' + esc(productsLayer ? productsLayer.formatPrice(canon.price) : '') +
          (canon.orderName && canon.orderName !== (canon.canonicalName || canon.name) ? ' · 약칭 ' + esc(canon.orderName) : '') +
          (options.length > 1 ? ' · 원산지 버전 ' + options.length + '개' : '') +
          (active && options.length > 1 ? ' · ' + esc(active.shortLabel || active.label) : '') +
        '</span>' +
      '</button>';
    }).join('');
  }

  function previewHtml(opts) {
    var o = opts || {};
    if (o.loading) return '<div class="empty dash-empty">제품 목록을 불러오는 중입니다…</div>';
    if (o.error) return '<div class="empty dash-empty">' + esc(o.error) + '</div>';
    var pv = o.preview;
    if (!pv) {
      return '<div class="showcard-empty">' +
        '<span class="badge badge-muted">미리보기</span>' +
        '<h3>제품을 선택하면 카드가 나타납니다</h3>' +
        '<p class="hint">이름표(원라벨) 문구와 쇼카드용 텍스트(제품명 · 가격 · 알레르기 · 원산지)를 미리 확인하고 복사할 수 있습니다.</p>' +
      '</div>';
    }
    var cid = pv.canonicalId || pv.id || '';
    var options = pv.originOptions || [];
    var pills = pv.hasOptions
      ? options.map(function (opt) {
          var isActive = opt.key === pv.originOptionKey;
          return '<button type="button" class="origin-pill' + (isActive ? ' is-active' : '') + '"' +
            ' role="radio" aria-checked="' + (isActive ? 'true' : 'false') + '"' +
            ' data-action="select-origin" data-canonical-id="' + esc(cid) + '" data-option-key="' + esc(opt.key) + '"' +
            ' title="' + esc(opt.diffSummary || opt.label || '') + '">' +
            esc(opt.shortLabel || opt.label || '') +
          '</button>';
        }).join('')
      : '';

    var originBox = pv.hasOptions
      ? '<div class="showcard-origin-box">' +
          '<span class="origin-preview-cap">원산지 버전 선택 <small>(' + (pv.originRealtime ? '실시간 동기화 · 전 기기 공유' : '원산지 관리 화면과 실시간 공유') + ')</small></span>' +
          '<div class="origin-pills" role="radiogroup" aria-label="' + esc(pv.title) + ' 원산지 버전 선택">' + pills + '</div>' +
          '<p class="origin-active-line">' +
            '<span class="origin-active-cap">현재 선택</span>' +
            '<strong class="origin-active-label">' + esc(pv.originLabel || pv.originShortLabel) + '</strong>' +
            (pv.originIsExplicit ? '<span class="badge badge-warn">' + (pv.originRealtime ? '관리자 선택' : '이 기기 선택') + '</span>' : '<span class="badge badge-muted">기본값</span>') +
          '</p>' +
          (pv.originRealtime ? '<p class="hint" data-showcard-origin-sync>' + ((productsLayer && productsLayer.canManageOriginSelection && productsLayer.canManageOriginSelection()) ? '선택하면 실시간으로 전 기기(원산지·쇼카드)에 반영됩니다.' : '원산지 선택 변경은 관리자만 저장할 수 있습니다. (읽기 전용)') + '</p>' : '') +
        '</div>'
      : '';

    return '<header class="card-head showcard-preview-head">' +
        '<div>' +
          '<span class="eyebrow">' + (pv.hasOptions ? 'MULTI ORIGIN' : 'PRODUCT MASTER') + '</span>' +
          '<h3>' + esc(pv.title) + '</h3>' +
          '<p class="origin-meta">' +
            '<span class="badge badge-muted">' + esc(pv.categoryText) + '</span>' +
            (pv.abbrText ? '<span class="badge badge-abbr" title="발주표 · 생산일지 약칭">약칭 · ' + esc(pv.abbrText) + '</span>' : '') +
            '<span class="origin-price">' + esc(pv.priceText) + '</span>' +
            (pv.active ? '' : '<span class="badge badge-muted">중단 제품</span>') +
          '</p>' +
        '</div>' +
        '<button type="button" class="btn btn-sm btn-ghost" data-action="clear-pick">선택 해제</button>' +
      '</header>' +
      originBox +
      '<div class="showcard-cards">' +
        '<div class="showcard-card-block">' +
          '<div class="origin-preview-head">' +
            '<span class="origin-preview-cap">이름표(원라벨) 출력 미리보기</span>' +
            '<button type="button" class="btn btn-sm" data-action="copy-label" data-canonical-id="' + esc(cid) + '">이름표 문구 복사</button>' +
          '</div>' +
          '<pre class="origin-label-text">' + esc(pv.labelText) + '</pre>' +
          '<p class="origin-origins-line">원산지 · ' + esc(pv.originText) + '</p>' +
        '</div>' +
        '<div class="showcard-card-block">' +
          '<div class="origin-preview-head">' +
            '<span class="origin-preview-cap">쇼카드 · POP 미리보기</span>' +
            '<button type="button" class="btn btn-sm btn-primary" data-action="copy-showcard" data-canonical-id="' + esc(cid) + '">쇼카드 문구 복사</button>' +
          '</div>' +
          '<div class="showcard-pop-preview">' +
            '<strong class="pop-name">' + esc(pv.title) + '</strong>' +
            '<span class="pop-price">' + esc(pv.priceText) + '</span>' +
            '<dl class="pop-meta">' +
              '<div><dt>알레르기</dt><dd>' + esc(pv.allergensText) + '</dd></div>' +
              '<div><dt>원산지</dt><dd>' + esc(pv.originText) + (pv.originLabel ? ' <span class="badge badge-accent">' + esc(pv.originLabel) + '</span>' : '') + '</dd></div>' +
              '<div><dt>지점</dt><dd>' + esc(pv.storesText) + '</dd></div>' +
            '</dl>' +
          '</div>' +
          '<pre class="origin-label-text showcard-text-preview" data-showcard-text>' + esc(buildShowcardText(pv)) + '</pre>' +
        '</div>' +
      '</div>' +
      showcardIngSectionHtml(pv);
  }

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

  function notifyOriginChange() {
    try {
      if (typeof window.dispatchEvent === 'function' && typeof window.CustomEvent === 'function') {
        window.dispatchEvent(new window.CustomEvent('hare-ws-origin-change'));
      }
    } catch (e) { /* ignore */ }
  }

  /* ---------------- 뷰 ---------------- */

  function mount(container) {
    var state = {
      index: null,
      loading: true,
      error: '',
      search: '',
      selectedId: readSelectedId(),
      manualIngId: ''
    };

    container.innerHTML =
      '<div class="page-head">' +
        '<div>' +
          '<span class="eyebrow">SHOWCARD · POP</span>' +
          '<h2>쇼카드 및 POP 스튜디오</h2>' +
          '<p>제품을 검색해 원산지 · 이름표(원라벨) · 쇼카드 문구를 미리 보고 복사합니다. 다중 원산지 제품은 여기서 바로 원산지를 전환할 수 있습니다.</p>' +
        '</div>' +
        '<div class="page-actions">' +
          '<a class="link-quiet" href="#/origin">원산지 관리 →</a>' +
          '<a class="btn btn-sm" href="' + esc(SHOWCARD_URL) + '" target="_blank" rel="noopener noreferrer">쇼카드 앱 열기 ↗</a>' +
        '</div>' +
      '</div>' +
      '<div class="showcard-layout">' +
        '<section class="card showcard-picker">' +
          '<header class="card-head">' +
            '<div>' +
              '<h3>제품 검색</h3>' +
              '<p class="hint">제품명 · 분류 · 원산지로 검색합니다.</p>' +
            '</div>' +
          '</header>' +
          '<label class="search-box showcard-search-box"><span class="sr-only">제품 검색</span>' +
            '<input type="search" class="search-input" data-showcard-search placeholder="예: 우유마들렌, 딸기잼" value="" autocomplete="off">' +
          '</label>' +
          '<div id="showcard-results" class="showcard-results"></div>' +
        '</section>' +
        '<section class="card showcard-preview" id="showcard-preview" aria-live="polite"></section>' +
      '</div>';

    var resultsHost = container.querySelector('#showcard-results');
    var previewHost = container.querySelector('#showcard-preview');

    function currentEntry() {
      return findCanonicalEntry(state.index, state.selectedId);
    }

    function renderResults() {
      if (!resultsHost || state.loading || state.error) return;
      resultsHost.innerHTML = searchResultsHtml({
        index: state.index,
        search: state.search,
        selectedId: state.selectedId
      });
    }

    function renderPreview() {
      if (!previewHost) return;
      var entry = currentEntry();
      if (!entry && state.selectedId) {
        state.selectedId = '';
        writeSelectedId('');
      }
      previewHost.innerHTML = previewHtml({
        loading: state.loading,
        error: state.error,
        preview: entry ? buildPreviewModel(entry, state.manualIngId) : null
      });
    }

    function renderAll() {
      if (state.loading || state.error) {
        if (resultsHost) resultsHost.innerHTML = '';
        if (previewHost) {
          previewHost.innerHTML = previewHtml({ loading: state.loading, error: state.error, preview: null });
        }
        return;
      }
      renderResults();
      renderPreview();
    }

    function pickProduct(cid) {
      if (cid !== state.selectedId) state.manualIngId = '';
      state.selectedId = cid || '';
      writeSelectedId(state.selectedId);
      renderResults();
      renderPreview();
      if (previewHost && previewHost.scrollIntoView) {
        try { previewHost.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
      }
    }

    function handleClick(e) {
      var actionBtn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!actionBtn || !container.contains(actionBtn)) return;
      var action = actionBtn.getAttribute('data-action');
      var cid = actionBtn.getAttribute('data-canonical-id') || state.selectedId;

      if (action === 'pick') {
        pickProduct(cid);
        return;
      }
      if (action === 'clear-pick') {
        pickProduct('');
        return;
      }
      if (action === 'showcard-ing-view' || action === 'copy-ing-origin') {
        var ingId = actionBtn.getAttribute('data-ing-id');
        var ing = (WS.ingredients && WS.ingredients.getById) ? WS.ingredients.getById(ingId) : null;
        if (!ing) return;
        if (action === 'showcard-ing-view') {
          if (ing.labelImageDataUrl && WS.ingredients.openLightbox) {
            WS.ingredients.openLightbox(ing.labelImageDataUrl, WS.ingredients.displayTitle(ing) + (ing.productName ? ' · ' + ing.productName : ''));
          }
          return;
        }
        var phrase = WS.ingredients.displayTitle ? WS.ingredients.displayTitle(ing) : (ing.ingredientName || '');
        copyToClipboard(phrase).then(function () {
          util.toast('원산지 문구를 복사했습니다. ' + phrase);
        }).catch(function () {
          util.toast('원산지 문구를 복사하지 못했습니다.', 'error');
        });
        return;
      }
      if (action === 'select-origin') {
        var optionKey = actionBtn.getAttribute('data-option-key');
        if (!cid || !optionKey || !productsLayer) return;
        if (productsLayer.isOriginRealtime && productsLayer.isOriginRealtime()) {
          if (!productsLayer.canManageOriginSelection()) {
            util.toast('원산지 선택은 관리자만 변경할 수 있습니다. (읽기 전용)', 'error');
            return;
          }
          productsLayer.saveOriginSelection(cid, optionKey).then(function () {
            var entryR = findCanonicalEntry(state.index, cid);
            var activeR = entryR ? productsLayer.getActiveOrigin(entryR) : null;
            if (activeR) util.toast((activeR.displayName || '') + ' → ' + activeR.label + ' 선택 (실시간 동기화 — 전 기기 반영)');
            renderAll();
          }).catch(function (err) {
            var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
            util.toast('원산지 선택을 저장하지 못했습니다. ' + msg, 'error');
            renderAll();
          });
          return;
        }
        productsLayer.setOriginSelection(cid, optionKey);
        notifyOriginChange();
        var entry = findCanonicalEntry(state.index, cid);
        var active = entry ? productsLayer.getActiveOrigin(entry) : null;
        if (active) util.toast((active.displayName || '') + ' → ' + active.label + ' 선택 (이 기기 미리보기)');
        renderAll();
        return;
      }
      if (action === 'copy-label' || action === 'copy-showcard') {
        var entry2 = findCanonicalEntry(state.index, cid);
        if (!entry2) return;
        var pv = buildPreviewModel(entry2);
        var text = action === 'copy-showcard' ? buildShowcardText(pv) : pv.labelText;
        copyToClipboard(text).then(function () {
          util.toast(action === 'copy-showcard' ? '쇼카드 문구를 복사했습니다.' : '이름표 문구를 복사했습니다.');
        }).catch(function () {
          util.toast('문구를 복사하지 못했습니다.', 'error');
        });
      }
    }

    function handleInput(e) {
      var t = e.target;
      if (!t || !t.matches || !t.matches('[data-showcard-search]')) return;
      state.search = t.value || '';
      renderResults();
    }

    function handleChange(e) {
      var t = e.target;
      if (!t || !t.matches || !t.matches('[data-showcard-ing-select]')) return;
      state.manualIngId = t.value || '';
      renderPreview();
    }

    function onStorage(e) {
      if (e && e.key && e.key !== (productsLayer && productsLayer.ORIGIN_SELECTION_KEY)) return;
      if (state.loading || state.error) return;
      renderResults();
      renderPreview();
    }

    function onOriginChange() {
      if (state.loading || state.error) return;
      renderResults();
      renderPreview();
    }

    var offCatalog = store.onValue(cfg.paths.catalog, function (raw) {
      state.index = productsLayer ? productsLayer.buildProductIndex(raw) : null;
      state.loading = false;
      state.error = '';
      renderAll();
    }, function (err) {
      state.loading = false;
      state.error = '제품·원산지 목록을 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
      renderAll();
    });

    /* 원산지 선택값 실시간 스냅샷(originSelection) 도착 시 다시 그리기 */
    var offOriginSync = (productsLayer && productsLayer.subscribeOriginSelection)
      ? productsLayer.subscribeOriginSelection(function () { if (!state.loading && !state.error) renderAll(); })
      : null;
    /* 재료·라벨 라이브러리 실시간 변경 → 미리보기(연결된 재료·라벨)만 갱신 */
    var offIngredients = (WS.ingredients && WS.ingredients.subscribe)
      ? WS.ingredients.subscribe(function () { if (!state.loading && !state.error) renderPreview(); })
      : null;
    var offAuth = (WS.auth && WS.auth.subscribe) ? WS.auth.subscribe(function () { if (!state.loading && !state.error) renderAll(); }) : null;

    container.addEventListener('click', handleClick);
    container.addEventListener('input', handleInput);
    container.addEventListener('change', handleChange);
    window.addEventListener('storage', onStorage);
    window.addEventListener('hare-ws-origin-change', onOriginChange);
    renderAll();

    return function cleanup() {
      if (offCatalog) { try { offCatalog(); } catch (e) { /* ignore */ } }
      if (offOriginSync) { try { offOriginSync(); } catch (e) { /* ignore */ } }
      if (offIngredients) { try { offIngredients(); } catch (e) { /* ignore */ } }
      if (offAuth) { try { offAuth(); } catch (e) { /* ignore */ } }
      container.removeEventListener('click', handleClick);
      container.removeEventListener('input', handleInput);
      container.removeEventListener('change', handleChange);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('hare-ws-origin-change', onOriginChange);
    };
  }

  WS.views.showcard = {
    mount: mount,
    helpers: {
      SELECTED_KEY: SELECTED_KEY,
      SHOWCARD_URL: SHOWCARD_URL,
      buildPreviewModel: buildPreviewModel,
      buildShowcardText: buildShowcardText,
      showcardIngItemHtml: showcardIngItemHtml,
      showcardIngSectionHtml: showcardIngSectionHtml,
      searchResultsHtml: searchResultsHtml,
      previewHtml: previewHtml
    }
  };
})();
